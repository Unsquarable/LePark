// Minimal scroll-spy for the right-edge vertical index (faithful to eyejoy.com/eyereader/)
const links = Array.from(document.querySelectorAll<HTMLAnchorElement>('.side-index a'));
const sections = links
  .map((a) => {
    const id = a.getAttribute('href')?.slice(1);
    return id ? document.getElementById(id) : null;
  })
  .filter((el): el is HTMLElement => el !== null);

if (sections.length > 0 && 'IntersectionObserver' in window) {
  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) {
          const id = entry.target.id;
          for (const a of links) {
            a.classList.toggle('active', a.getAttribute('href') === `#${id}`);
          }
        }
      }
    },
    { rootMargin: '-35% 0px -55% 0px', threshold: 0 }
  );

  for (const sec of sections) observer.observe(sec);
}
