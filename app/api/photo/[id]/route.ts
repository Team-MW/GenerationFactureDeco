import { getPhoto } from "@/lib/orders/photos";

export const dynamic = "force-dynamic";

/** La photo d'un produit. L'adresse porte la date de la photo (?v=…) : le navigateur peut donc la garder longtemps. */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const photo = await getPhoto(id).catch(() => null);
  if (!photo) return new Response(null, { status: 404 });
  return new Response(new Uint8Array(photo), { headers: { "Content-Type": "image/jpeg", "Cache-Control": "private, max-age=31536000, immutable" } });
}
