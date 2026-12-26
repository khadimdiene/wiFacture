/**
 * Listes par boutique : `run` reçoit la boutique à filtrer (null = toutes).
 * Si la base n'a pas encore la colonne store_id (mise à jour SQL non exécutée),
 * on relance sans filtre plutôt que d'afficher une erreur.
 */
export async function inStore<R extends { error: { message?: string } | null }>(
  storeId: string | null,
  run: (storeId: string | null) => PromiseLike<R>,
): Promise<R> {
  const first = await run(storeId);
  if (storeId && first.error?.message?.includes("store_id")) return run(null);
  return first;
}
