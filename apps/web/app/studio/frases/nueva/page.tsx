"use client";

import { NoAccess } from "@/components/layout/studio-nav";
import { CatalogGate } from "@/components/studio/catalog-gate";
import { EntryForm } from "@/components/studio/entry-form";
import { PageHeader } from "@/components/ui/primitives";
import { useCanEditCatalog } from "@/lib/auth/account-provider";

export default function NewEntryPage() {
  const canEdit = useCanEditCatalog();
  return (
    <>
      <PageHeader title="Nueva entrada" description="Registra una frase o seña suelta. Al guardarla podrás subir su video maestro." />
      <CatalogGate>{canEdit ? <EntryForm /> : <NoAccess what="editar el catálogo" />}</CatalogGate>
    </>
  );
}
