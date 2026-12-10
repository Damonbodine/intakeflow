export const dynamic = 'force-dynamic';

import { FunderReport } from "@/components/intake/funder-report";
import { RoleGuard } from "@/components/role-guard";

export default function FunderReportPage() {
  return (
    <RoleGuard allowedRoles={["Admin", "ProgramManager", "IntakeWorker"]}>
      <div>
        <h1 className="text-2xl font-bold mb-2">Unduplicated clients</h1>
        <p className="mb-6 text-sm text-muted-foreground">
          Unique people served in a date range, for funder reports. Each person counts once, even with several enrollments. Counts only: no names
          or contact details are included.
        </p>
        <FunderReport />
      </div>
    </RoleGuard>
  );
}
