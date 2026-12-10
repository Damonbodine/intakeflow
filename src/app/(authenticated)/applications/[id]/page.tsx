"use client";
import Link from "next/link";
import { useQuery } from "convex/react";
import { api } from "@convex/_generated/api";
import { useParams } from "next/navigation";
import { Card, CardContent } from "@/components/ui/card";
import { StatusBadge } from "@/components/status-badge";
import { ApplicantDetailsCard, ApplicationEligibilityCard, ApplicationStatusControl } from "@/components/intake/applicant-details";
import { ClientDocumentsPanel } from "@/components/intake/client-documents-panel";
import type { Id } from "@convex/_generated/dataModel";

export default function ApplicationDetailPage() {
  const params = useParams();
  const applicationId = params.id as Id<"applications">;
  const application = useQuery(api.applications.getById, { id: applicationId });
  const user = useQuery(api.users.getCurrentUser);
  if (application === undefined) return <div className="p-8 text-muted-foreground">Loading...</div>;
  if (!application) return <div className="p-8 text-muted-foreground">Application not found</div>;
  const canDelete = user?.role === "Admin" || user?.role === "ProgramManager";

  return (
    <div className="space-y-6" data-demo="application-detail">
      <div className="flex flex-wrap items-center gap-4">
        <h1 className="text-2xl font-bold">Application Detail</h1>
        <StatusBadge status={application.status} />
        {application.referenceNumber && <span className="font-mono text-sm text-muted-foreground">{application.referenceNumber}</span>}
      </div>
      <ApplicationStatusControl applicationId={applicationId} status={application.status} />
      <Card>
        <CardContent className="pt-6 space-y-2 text-sm">
          <div className="flex justify-between"><span className="text-muted-foreground">Client</span><Link href={`/clients/${application.clientId}`} className="text-primary underline-offset-4 hover:underline">{application.clientName}</Link></div>
          <div className="flex justify-between"><span className="text-muted-foreground">Program</span><Link href={`/programs/${application.programId}`} className="text-primary underline-offset-4 hover:underline">{application.programName}</Link></div>
          <div className="flex justify-between"><span className="text-muted-foreground">Urgency</span><StatusBadge status={application.urgencyLevel} /></div>
          <div className="flex justify-between"><span className="text-muted-foreground">Submitted</span><span>{new Date(application.submittedAt).toLocaleDateString()}</span></div>
          {application.notes && <div><span className="text-muted-foreground">Notes:</span> <span>{application.notes}</span></div>}
        </CardContent>
      </Card>
      <div className="grid gap-6 lg:grid-cols-2">
        <ApplicationEligibilityCard applicationId={applicationId} />
        <ApplicantDetailsCard applicationId={applicationId} />
      </div>
      <ClientDocumentsPanel clientId={application.clientId} applicationId={applicationId} canDelete={canDelete} />
    </div>
  );
}
