/** Silhouette de page affichée instantanément pendant le chargement (au lieu d'un écran vide). */
export function PageSkeleton() {
  return (
    <div className="space-y-5" aria-busy="true" aria-label="Chargement">
      <div className="skeleton h-8 w-48" />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="skeleton h-24" />
        ))}
      </div>
      <div className="space-y-2.5">
        {[0, 1, 2, 3, 4].map((i) => (
          <div key={i} className="skeleton h-16" />
        ))}
      </div>
    </div>
  );
}
