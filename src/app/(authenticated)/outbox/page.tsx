export const dynamic = 'force-dynamic';

import { OutboxTable } from "@/components/intake/outbox-table";
import { RoleGuard } from "@/components/role-guard";

export default function OutboxPage() {
  return (
    <RoleGuard allowedRoles={["Admin", "ProgramManager", "IntakeWorker"]}>
      <div>
        <h1 className="text-2xl font-bold mb-2">Outbox</h1>
        <p className="mb-6 text-sm text-muted-foreground">Every email the app sends to applicants. Private resume links are hidden here.</p>
        <OutboxTable />
      </div>
    </RoleGuard>
  );
}
