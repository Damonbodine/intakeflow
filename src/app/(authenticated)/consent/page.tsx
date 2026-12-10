export const dynamic = 'force-dynamic';

import { ConsentEditor } from "@/components/intake/consent-editor";
import { RoleGuard } from "@/components/role-guard";

export default function ConsentPage() {
  return (
    <RoleGuard allowedRoles={["Admin", "ProgramManager", "IntakeWorker"]}>
      <div>
        <h1 className="text-2xl font-bold mb-2">Consent text</h1>
        <p className="mb-6 text-sm text-muted-foreground">
          The agreement applicants accept on the online form. Each application stores the version and time it was accepted.
        </p>
        <ConsentEditor />
      </div>
    </RoleGuard>
  );
}
