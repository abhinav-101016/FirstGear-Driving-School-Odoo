import React from 'react';
import { AlertTriangle } from 'lucide-react';
import { getRoleConfig } from '../lib/roleConfig.js';

export default function FloatingActions({ authUser, onOpenModal, onAction }) {
  const roleCfg = authUser ? getRoleConfig(authUser.role) : null;
  const showBreakdownFab = !roleCfg || roleCfg.showBreakdownFab;

  return (
    <div className="fg-fab-stack" aria-label="Urgent help shortcuts">
      {showBreakdownFab && (
        <button
          type="button"
          className="fg-fab-emergency"
          aria-label="Report a vehicle breakdown or get urgent lesson help"
          onClick={() =>
            roleCfg
              ? onOpenModal({ type: 'breakdown', initialTab: 'breakdown' })
              : onAction('breakdown')
          }
        >
          <AlertTriangle size={20} strokeWidth={2.2} aria-hidden="true" />
          <span>
            Report
            <br />
            breakdown
          </span>
        </button>
      )}

      <button
        type="button"
        className="fg-fab-chat"
        aria-label="Open support chat"
        onClick={() =>
          roleCfg ? onOpenModal({ type: 'chat' }) : onAction('chat')
        }
      >
        Chat
      </button>
    </div>
  );
}
