// Version actuellement en ligne. L'application la compare à la sienne
// pour annoncer une mise à jour (voir components/layout/UpdateNotifier).
export function GET() {
  return Response.json(
    { version: process.env.APP_VERSION ?? "dev" },
    { headers: { "Cache-Control": "no-store, max-age=0" } },
  );
}
