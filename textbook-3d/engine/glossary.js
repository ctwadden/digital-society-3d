// glossary.js: key-word cards. Every bold term in the chapter is written as
// <a class="term" href="#kw-<id>">word</a> and links to its card here.
export function renderGlossary(host, words) {
  host.innerHTML = words.map((w) => `
    <article class="kw" id="kw-${w.id}">
      <h3>${w.term}</h3>
      <p>${w.def}</p>
      ${w.eg ? `<p class="eg">Example: ${w.eg}</p>` : ''}
    </article>`).join('');
  // Warn in the console (for the builder) if a term link has no card.
  document.querySelectorAll('a.term').forEach((a) => {
    const id = a.getAttribute('href').slice(1);
    if (!document.getElementById(id)) console.warn('Glossary card missing for', id);
  });
}
