const test = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const path = require('node:path');
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const cloudinary = require('../config/cloudinary');
const School = require('../models/School');
const User = require('../models/user');
const AdministrativeAuditLog = require('../models/AdministrativeAuditLog');
const FeedPost = require('../models/FeedPost');
const { createStudent } = require('../controllers/schoolControllers');
const { createPost } = require('../controllers/feedController');

const makeResponse = () => ({
  statusCode: null,
  body: null,
  status(code) {
    this.statusCode = code;
    return this;
  },
  json(body) {
    this.body = body;
    return this;
  }
});

test('Cloudinary URL configuration is preserved when individual keys are absent', () => {
  const env = { ...process.env };
  env.CLOUDINARY_URL = 'cloudinary://test-key:test-secret@test-cloud';
  delete env.CLOUDINARY_CLOUD_NAME;
  delete env.CLOUDINARY_API_KEY;
  delete env.CLOUDINARY_API_SECRET;

  const script = [
    "const cloudinary = require('./config/cloudinary');",
    'const config = cloudinary.config();',
    'process.stdout.write(JSON.stringify({',
    '  cloudName: config.cloud_name,',
    '  apiKey: config.api_key,',
    '  apiSecret: config.api_secret',
    '}));'
  ].join('\n');
  const result = spawnSync(process.execPath, ['-e', script], {
    cwd: path.join(__dirname, '..'),
    env,
    encoding: 'utf8'
  });

  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(JSON.parse(result.stdout), {
    cloudName: 'test-cloud',
    apiKey: 'test-key',
    apiSecret: 'test-secret'
  });
});

test('individual Cloudinary credentials configure the SDK', () => {
  const env = {
    ...process.env,
    CLOUDINARY_CLOUD_NAME: 'individual-cloud',
    CLOUDINARY_API_KEY: 'individual-key',
    CLOUDINARY_API_SECRET: 'individual-secret'
  };
  delete env.CLOUDINARY_URL;

  const script = [
    "const cloudinary = require('./config/cloudinary');",
    'const config = cloudinary.config();',
    'process.stdout.write(JSON.stringify({',
    '  cloudName: config.cloud_name,',
    '  apiKey: config.api_key,',
    '  apiSecret: config.api_secret',
    '}));'
  ].join('\n');
  const result = spawnSync(process.execPath, ['-e', script], {
    cwd: path.join(__dirname, '..'),
    env,
    encoding: 'utf8'
  });

  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(JSON.parse(result.stdout), {
    cloudName: 'individual-cloud',
    apiKey: 'individual-key',
    apiSecret: 'individual-secret'
  });
});

test('individual Cloudinary credentials override only matching URL settings', () => {
  const env = {
    ...process.env,
    CLOUDINARY_URL: 'cloudinary://url-key:url-secret@url-cloud',
    CLOUDINARY_API_KEY: 'individual-key'
  };
  delete env.CLOUDINARY_CLOUD_NAME;
  delete env.CLOUDINARY_API_SECRET;

  const script = [
    "const cloudinary = require('./config/cloudinary');",
    'const config = cloudinary.config();',
    'process.stdout.write(JSON.stringify({',
    '  cloudName: config.cloud_name,',
    '  apiKey: config.api_key,',
    '  apiSecret: config.api_secret',
    '}));'
  ].join('\n');
  const result = spawnSync(process.execPath, ['-e', script], {
    cwd: path.join(__dirname, '..'),
    env,
    encoding: 'utf8'
  });

  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(JSON.parse(result.stdout), {
    cloudName: 'url-cloud',
    apiKey: 'individual-key',
    apiSecret: 'url-secret'
  });
});

test('student provisioning accepts a photo and returns its generated access details', async t => {
  const schoolId = new mongoose.Types.ObjectId();
  const studentId = new mongoose.Types.ObjectId();
  const session = {
    withTransaction: callback => callback(),
    endSession: async () => {}
  };
  const school = {
    _id: schoolId,
    applicationStatus: 'Approved',
    schoolCode: 'TEST01'
  };
  let studentDocument;
  let uploaded = false;

  t.mock.method(School, 'findById', async id => {
    assert.equal(String(id), String(schoolId));
    return school;
  });
  t.mock.method(mongoose, 'startSession', async () => session);
  t.mock.method(cloudinary.uploader, 'upload_stream', (_options, callback) => ({
    end(buffer) {
      assert.deepEqual(buffer, Buffer.from('student-photo'));
      uploaded = true;
      callback(null, {
        secure_url: 'https://images.example.test/student.webp',
        public_id: 'test-student-photo'
      });
    }
  }));
  t.mock.method(User, 'exists', async () => null);
  t.mock.method(bcrypt, 'hash', async () => 'hashed-password');
  t.mock.method(User, 'create', async (documents, options) => {
    assert.equal(options.session, session);
    studentDocument = documents[0];
    return [{ ...studentDocument, _id: studentId }];
  });
  let auditDocument;
  t.mock.method(AdministrativeAuditLog, 'create', async (documents, options) => {
    assert.equal(options.session, session);
    auditDocument = documents[0];
    return documents;
  });

  const response = makeResponse();
  await createStudent({
    body: {
      fullName: 'Test Student',
      email: '',
      className: 'JSS 1',
      homeAddress: ''
    },
    file: { buffer: Buffer.from('student-photo') },
    user: { _id: new mongoose.Types.ObjectId(), school: schoolId }
  }, response);

  assert.equal(response.statusCode, 201);
  assert.equal(uploaded, true);
  assert.match(response.body.student.studentId, /^STU-[A-F0-9]{10}$/);
  assert.equal(response.body.student.schoolCode, 'TEST01');
  assert.equal(response.body.student.mustChangePassword, true);
  assert.equal(studentDocument.profileImage, 'https://images.example.test/student.webp');
  assert.equal(studentDocument.profileImageLocked, true);
  assert.equal(String(auditDocument.details.student), String(studentId));
});

test('audit failure rolls back the student before a retry', async t => {
  const schoolId = new mongoose.Types.ObjectId();
  const actorId = new mongoose.Types.ObjectId();
  const committed = { students: [], auditLogs: [] };
  let activeTransaction = null;
  let auditAttempts = 0;
  const session = {
    withTransaction: async callback => {
      activeTransaction = { students: [], auditLogs: [] };
      try {
        const result = await callback();
        committed.students.push(...activeTransaction.students);
        committed.auditLogs.push(...activeTransaction.auditLogs);
        return result;
      } finally {
        activeTransaction = null;
      }
    },
    endSession: async () => {}
  };

  t.mock.method(School, 'findById', async () => ({
    _id: schoolId,
    applicationStatus: 'Approved',
    schoolCode: 'TEST01'
  }));
  t.mock.method(mongoose, 'startSession', async () => session);
  t.mock.method(User, 'exists', async () => null);
  t.mock.method(bcrypt, 'hash', async () => 'hashed-password');
  t.mock.method(User, 'create', async (documents, options) => {
    assert.equal(options.session, session);
    const student = {
      ...documents[0],
      _id: new mongoose.Types.ObjectId()
    };
    activeTransaction.students.push(student);
    return [student];
  });
  t.mock.method(AdministrativeAuditLog, 'create', async (documents, options) => {
    assert.equal(options.session, session);
    auditAttempts += 1;
    if (auditAttempts === 1) {
      throw new Error('Simulated audit storage failure');
    }
    activeTransaction.auditLogs.push(...documents);
    return documents;
  });

  const request = {
    body: { fullName: 'Test Student' },
    user: { _id: actorId, school: schoolId }
  };
  const failedResponse = makeResponse();
  await createStudent(request, failedResponse);

  assert.equal(failedResponse.statusCode, 500);
  assert.equal(committed.students.length, 0);
  assert.equal(committed.auditLogs.length, 0);

  const retryResponse = makeResponse();
  await createStudent(request, retryResponse);

  assert.equal(retryResponse.statusCode, 201);
  assert.equal(committed.students.length, 1);
  assert.equal(committed.auditLogs.length, 1);
  assert.equal(
    String(committed.auditLogs[0].details.student),
    String(committed.students[0]._id)
  );
});

test('feed publishing uploads and stores the maximum of five images', async t => {
  const schoolId = new mongoose.Types.ObjectId();
  const authorId = new mongoose.Types.ObjectId();
  const uploadedImages = [];
  let savedPost;

  t.mock.method(cloudinary.uploader, 'upload_stream', (_options, callback) => ({
    end(buffer) {
      const index = uploadedImages.length;
      assert.equal(buffer.toString(), `image-${index + 1}`);
      const result = {
        secure_url: `https://images.example.test/feed-${index + 1}.webp`,
        public_id: `test-feed-image-${index + 1}`
      };
      uploadedImages.push(result);
      callback(null, result);
    }
  }));
  t.mock.method(FeedPost, 'create', async document => {
    savedPost = document;
    return {
      ...document,
      _id: new mongoose.Types.ObjectId(),
      likes: [],
      comments: [],
      toObject() {
        return {
          ...document,
          _id: this._id,
          likes: this.likes,
          comments: this.comments
        };
      },
      populate: async function populate() {
        return this;
      }
    };
  });

  const response = makeResponse();
  await createPost({
    body: { content: 'School update' },
    files: Array.from({ length: 5 }, (_, index) => ({
      buffer: Buffer.from(`image-${index + 1}`)
    })),
    user: { _id: authorId, school: schoolId, role: 'school_admin' }
  }, response);

  assert.equal(response.statusCode, 201);
  assert.equal(uploadedImages.length, 5);
  assert.equal(savedPost.images.length, 5);
  assert.equal(response.body.post.images.length, 5);
  assert.equal(response.body.post.content, 'School update');
});

test('image upload failures return actionable messages for both workflows', async t => {
  const schoolId = new mongoose.Types.ObjectId();
  const uploadFailure = () => ({
    end() {
      callback(new Error('Cloudinary rejected the upload'));
    }
  });
  let callback;
  t.mock.method(cloudinary.uploader, 'upload_stream', (_options, done) => {
    callback = done;
    return uploadFailure();
  });

  const studentResponse = makeResponse();
  t.mock.method(School, 'findById', async () => ({
    _id: schoolId,
    applicationStatus: 'Approved'
  }));
  await createStudent({
    body: { fullName: 'Test Student' },
    file: { buffer: Buffer.from('photo') },
    user: { _id: new mongoose.Types.ObjectId(), school: schoolId }
  }, studentResponse);

  assert.equal(studentResponse.statusCode, 502);
  assert.equal(studentResponse.body.code, 'STUDENT_PHOTO_UPLOAD_FAILED');
  assert.match(studentResponse.body.message, /student photo/);

  const feedResponse = makeResponse();
  await createPost({
    body: { content: 'School update' },
    files: [{ buffer: Buffer.from('image') }],
    user: {
      _id: new mongoose.Types.ObjectId(),
      school: schoolId,
      role: 'school_admin'
    }
  }, feedResponse);

  assert.equal(feedResponse.statusCode, 502);
  assert.equal(feedResponse.body.code, 'FEED_IMAGE_UPLOAD_FAILED');
  assert.match(feedResponse.body.message, /feed images/);
});
