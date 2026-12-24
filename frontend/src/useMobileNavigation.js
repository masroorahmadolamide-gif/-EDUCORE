import { useCallback, useEffect, useRef, useState } from 'react';

function useMobileNavigation(desktopQuery) {
  const containerRef = useRef(null);
  const [isOpen, setIsOpen] = useState(false);

  const close = useCallback(() => setIsOpen(false), []);
  const toggle = useCallback(() => setIsOpen(open => !open), []);

  useEffect(() => {
    const handlePointerDown = event => {
      if (!containerRef.current?.contains(event.target)) close();
    };
    const handleKeyDown = event => {
      if (event.key === 'Escape') close();
    };

    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);

    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [close]);

  useEffect(() => {
    if (!desktopQuery || typeof window.matchMedia !== 'function') return undefined;

    const desktop = window.matchMedia(desktopQuery);
    const closeOnDesktop = event => {
      if (event.matches) close();
    };

    desktop.addEventListener?.('change', closeOnDesktop);
    return () => desktop.removeEventListener?.('change', closeOnDesktop);
  }, [close, desktopQuery]);

  return { containerRef, isOpen, toggle, close };
}

export default useMobileNavigation;
