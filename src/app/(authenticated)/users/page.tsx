"use client";
import { useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { api } from "@convex/_generated/api";
import { Id } from "@convex/_generated/dataModel";
import { RoleGuard } from "@/components/role-guard";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

const ROLES = ["Admin", "ProgramManager", "IntakeWorker", "ClientUser"] as const;
type Role = (typeof ROLES)[number];

function roleLabel(role: string) {
  return role.replace(/([A-Z])/g, " $1").trim();
}

function UsersAdmin() {
  const users = useQuery(api.users.listForAdmin);
  const clients = useQuery(api.clients.list, {});
  const me = useQuery(api.users.getCurrentUser);
  const updateUser = useMutation(api.users.update);
  const [error, setError] = useState<string | null>(null);

  async function run(fn: () => Promise<unknown>) {
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong");
    }
  }

  if (!users) return <div className="p-4 text-muted-foreground">Loading...</div>;

  return (
    <div>
      <h1 className="text-2xl font-bold mb-2">Users</h1>
      <p className="mb-6 text-sm text-muted-foreground">
        New sign-ups wait here until you activate them. A Client User only sees the client record you link them to.
      </p>
      {error && <p className="mb-4 text-sm text-destructive">{error}</p>}
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Name</TableHead>
            <TableHead>Email</TableHead>
            <TableHead>Role</TableHead>
            <TableHead>Linked client</TableHead>
            <TableHead>Access</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {users.map((u) => {
            const isMe = u._id === me?._id;
            return (
              <TableRow key={u._id}>
                <TableCell className="font-medium">{u.name}</TableCell>
                <TableCell className="text-muted-foreground">{u.email}</TableCell>
                <TableCell>
                  {isMe ? (
                    <Badge variant="outline">{roleLabel(u.role)}</Badge>
                  ) : (
                    <select
                      aria-label={`Role for ${u.name}`}
                      className="h-8 rounded-md border bg-background px-2 text-sm"
                      value={u.role}
                      onChange={(e) => run(() => updateUser({ id: u._id, role: e.target.value as Role }))}
                    >
                      {ROLES.map((r) => (
                        <option key={r} value={r}>{roleLabel(r)}</option>
                      ))}
                    </select>
                  )}
                </TableCell>
                <TableCell>
                  {u.role === "ClientUser" ? (
                    <select
                      aria-label={`Linked client for ${u.name}`}
                      className="h-8 max-w-48 rounded-md border bg-background px-2 text-sm"
                      value={u.clientId ?? ""}
                      onChange={(e) =>
                        run(() =>
                          updateUser({
                            id: u._id,
                            clientId: e.target.value ? (e.target.value as Id<"clients">) : null,
                          })
                        )
                      }
                    >
                      <option value="">Not linked</option>
                      {(clients ?? []).map((c) => (
                        <option key={c._id} value={c._id}>{c.firstName} {c.lastName}</option>
                      ))}
                    </select>
                  ) : (
                    <span className="text-muted-foreground">-</span>
                  )}
                </TableCell>
                <TableCell>
                  {isMe ? (
                    "Active"
                  ) : (
                    <Button
                      size="sm"
                      variant={u.isActive ? "outline" : "default"}
                      onClick={() => run(() => updateUser({ id: u._id, isActive: !u.isActive }))}
                    >
                      {u.isActive ? "Deactivate" : "Activate"}
                    </Button>
                  )}
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
}

export default function UsersPage() {
  return (
    <RoleGuard allowedRoles={["Admin"]}>
      <UsersAdmin />
    </RoleGuard>
  );
}
