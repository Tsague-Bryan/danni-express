import React from 'react';

export function isChristmasSeason(date = new Date()) {
  const month = date.getMonth();
  const day = date.getDate();
  return (month === 11) || (month === 0 && day <= 10);
}

export function SeasonalLogo({ alt = 'Danni Express', style, className = '' }) {
  const festive = isChristmasSeason();
  return <span className={`seasonal-logo ${className}`}>
    <img src="/logo-danni.png" alt={alt} style={style} />
    {festive && <svg className="seasonal-santa-hat" viewBox="0 0 68 52" aria-hidden="true" focusable="false">
      <path className="santa-hat-cap" d="M5 37C13 22 27 4 37 5c8 1 14 15 23 24-7 1-11 6-11 14-11-7-25-9-44-6Z" />
      <path className="santa-hat-brim" d="M5 36c12-4 27-4 43 2 4 2 7 4 6 7-1 4-4 5-8 3-14-6-27-8-40-5-4 1-7-1-7-4 0-2 2-3 6-3Z" />
      <circle className="santa-hat-pom" cx="60" cy="29" r="6.5" />
    </svg>}
  </span>;
}

export function ChristmasLights() {
  if (!isChristmasSeason()) return null;
  return <div className="christmas-lights" aria-hidden="true">{['#ef4444', '#facc15', '#22c55e', '#38bdf8', '#fb7185', '#facc15', '#4ade80'].map((color, index) => <i key={index} style={{ '--bulb-color': color, '--delay': `${index * 0.19}s` }} />)}</div>;
}
