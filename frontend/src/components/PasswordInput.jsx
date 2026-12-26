import React, { useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';

export default function PasswordInput({
  id,
  className = 'fg-input',
  value,
  onChange,
  placeholder,
  required,
  autoComplete,
}) {
  const [visible, setVisible] = useState(false);

  return (
    <div className="fg-password-wrap">
      <input
        id={id}
        type={visible ? 'text' : 'password'}
        className={`${className} fg-password-input`}
        value={value}
        onChange={onChange}
        placeholder={placeholder}
        required={required}
        autoComplete={autoComplete}
      />
      <button
        type="button"
        className="fg-password-toggle"
        onClick={() => setVisible((prev) => !prev)}
        aria-label={visible ? 'Hide password' : 'Show password'}
        title={visible ? 'Hide password' : 'Show password'}
      >
        {visible ? <EyeOff size={18} /> : <Eye size={18} />}
      </button>
    </div>
  );
}
