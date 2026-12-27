import React from 'react';

export default function EmptyState({ title, hint }) {
  return (
    <div className="fg-ops-empty">
      <div className="fg-ops-empty-title">{title}</div>
      {hint && <div className="fg-ops-empty-hint">{hint}</div>}
    </div>
  );
}
