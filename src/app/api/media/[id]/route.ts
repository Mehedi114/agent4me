import { readMedia } from "@/lib/mediaStore";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

export async function GET(_req: Request, { params }: Params) {
  const { id } = await params;
  const media = readMedia(id);
  if (!media) return new Response("Image not found", { status: 404 });
  return new Response(new Uint8Array(media.data), {
    headers: {
      "content-type": media.contentType,
      "cache-control": "private, max-age=3600",
      "content-disposition": `inline; filename="${id}"`,
    },
  });
}
