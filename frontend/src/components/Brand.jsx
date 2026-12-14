import React from "react";
import { SeasonalLogo } from './SeasonalLogo';

export function Brand({ size = "normal" }) {
  return (
    <div className={`brand brand-${size}`}>
      <SeasonalLogo alt="Danni Express" />
      <div className="brand-text">
        <strong>Danni Express</strong>
        <span>Vous confiez, nous livrons.</span>
      </div>
    </div>
  );
}
