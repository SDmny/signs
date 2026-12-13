import { CameraPermission } from "@/components/studio/camera-permission";
import { Catalog } from "@/components/studio/catalog";

export default function CatalogPage() {
  return (
    <>
      <CameraPermission />
      <Catalog />
    </>
  );
}
