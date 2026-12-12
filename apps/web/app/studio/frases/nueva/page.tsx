"use client";

import { NoAccess } from "@/components/layout/studio-nav";
import { EntryForm } from "@/components/studio/entry-form";
import { PageHeader } from "@/components/ui/primitives";
import { useMe } from "@/lib/data/provider";
import { can } from "@/lib/domain/permissions.ts";

export default function NewEntryPage() {
  const me = useMe();
  return (
    <>
      <PageHeader title="Nueva entrada" description="Registra una frase o seña suelta con su información lingüística. El video maestro se sube después en su ficha." />
      {can(me.role, "catalog.edit") ? <EntryForm /> : <NoAccess what="editar el catálogo" />}
    </>
  );
}
