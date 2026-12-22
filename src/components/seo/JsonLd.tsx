/** Données structurées schema.org, lues par Google et les assistants IA. */
export function JsonLd({ data }: { data: object }) {
  // « < » échappé : un texte ne peut pas fermer la balise script.
  const json = JSON.stringify(data).replace(/</g, "\\u003c");
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: json }} />;
}
