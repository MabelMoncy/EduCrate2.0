import React, { useEffect, useState } from 'react';

const getInitials = (name, email) => {
  const source = (name || email || 'U').trim();
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
};

export default function Avatar({
  src = '',
  name = '',
  email = '',
  usePhoto = true,
  size = 'sm', // 'xs' | 'sm' | 'md' | 'lg'
  className = '',
}) {
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [src, usePhoto]);

  const sizeClasses = {
    xs: 'w-6 h-6 text-[10px]',
    sm: 'w-7 h-7 text-xs',
    md: 'w-10 h-10 text-sm',
    lg: 'w-24 h-24 sm:w-28 sm:h-28 text-2xl sm:text-3xl',
  }[size] || 'w-7 h-7 text-xs';

  const showImg = Boolean(usePhoto && src && !imgFailed);

  if (showImg) {
    return (
      <img
        src={src}
        alt={name || 'Profile avatar'}
        referrerPolicy="no-referrer"
        onError={() => setImgFailed(true)}
        className={`${sizeClasses} rounded-full object-cover shrink-0 ${className}`}
      />
    );
  }

  return (
    <div
      aria-hidden="true"
      className={`${sizeClasses} rounded-full bg-gradient-to-br from-violet-600 to-indigo-600 text-white font-bold flex items-center justify-center shrink-0 select-none ${className}`}
    >
      {getInitials(name, email)}
    </div>
  );
}

