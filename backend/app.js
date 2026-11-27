
const express = require('express');
const cors = require('cors');

const authRoutes = require('./routes/authRoutes');
const schoolRoutes = require('./routes/schoolRoutes');
const invitationRoutes = require('./routes/invitationRoutes');
const feedRoutes = require('./routes/feedRoutes');

const app = express();

app.use(cors());
app.use(express.json());

app.get('/', (req, res) => {
  res.json({
    success: true,
    message: 'Welcome to EDUCORE API 🚀'
  });
});

// Authentication routes
app.use('/api/auth', authRoutes);
app.use('/api/schools', schoolRoutes);
app.use('/api/invitations', invitationRoutes);
app.use('/api/feed', feedRoutes);

module.exports = app;
