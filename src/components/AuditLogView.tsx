import { useMemo, useState } from 'react';
import { Search, Shield } from 'lucide-react';
import { useFinance } from '@/src/context/FinanceContext';

function formatTimestamp(ts: unknown): string {
  if (!ts) return 'Pending';
  if (typeof ts === 'object' && ts !== null && 'toDate' in ts) {
    return (ts as { toDate: () => Date }).toDate().toLocaleString();
  }
  return String(ts);
}

export function AuditLogView() {
  const { auditLogs, canViewAuditLogs } = useFinance();
  const [search, setSearch] = useState('');
  const [entityFilter, setEntityFilter] = useState('');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return auditLogs.filter((log) => {
      if (entityFilter && log.entityType !== entityFilter) return false;
      if (!q) return true;
      return (
        log.action.toLowerCase().includes(q) ||
        log.summary.toLowerCase().includes(q) ||
        log.performedByName.toLowerCase().includes(q)
      );
    });
  }, [auditLogs, search, entityFilter]);

  if (!canViewAuditLogs) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
        <Shield className="w-8 h-8 text-slate-400 mx-auto mb-3" />
        <h3 className="text-sm font-semibold text-slate-900">Restricted Audit Trail</h3>
        <p className="text-xs text-slate-500 mt-1">
          Only Super Admin, Accountant, and Administrator roles can view financial audit logs.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search action, staff name, or summary..."
            className="w-full pl-9 pr-3 py-2 text-xs border border-slate-300 rounded-lg"
          />
        </div>

        <select
          value={entityFilter}
          onChange={(e) => setEntityFilter(e.target.value)}
          className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
        >
          <option value="">All Entities</option>
          {['Payment', 'Expense', 'Student', 'FeeStructure', 'AcademicSession', 'User', 'SchoolSettings', 'System'].map(
            (e) => (
              <option key={e} value={e}>
                {e}
              </option>
            )
          )}
        </select>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200">
          <h3 className="text-sm font-semibold text-slate-900">
            Immutable Financial & Administrative Audit Log ({filtered.length})
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="py-3 px-4 font-medium">Timestamp</th>
                <th className="py-3 px-4 font-medium">Action</th>
                <th className="py-3 px-4 font-medium">Entity</th>
                <th className="py-3 px-4 font-medium">Activity Summary</th>
                <th className="py-3 px-4 font-medium">Performed By</th>
                <th className="py-3 px-4 font-medium">Role</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-slate-500">
                    No audit log entries recorded yet.
                  </td>
                </tr>
              ) : (
                filtered.map((log) => (
                  <tr key={log.id} className="hover:bg-slate-50">
                    <td className="py-3 px-4 font-mono text-[11px] text-slate-600 whitespace-nowrap">
                      {formatTimestamp(log.createdAt)}
                    </td>
                    <td className="py-3 px-4 font-mono font-semibold text-[#0F294A]">
                      {log.action}
                    </td>
                    <td className="py-3 px-4 text-slate-700">{log.entityType}</td>
                    <td className="py-3 px-4 text-slate-800">{log.summary}</td>
                    <td className="py-3 px-4 font-medium text-slate-900">{log.performedByName}</td>
                    <td className="py-3 px-4 text-slate-600 capitalize">
                      {log.performedByRole.replace('_', ' ')}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
