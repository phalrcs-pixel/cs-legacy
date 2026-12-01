export default function ProfileSectionNav({ sections }) {
  function open(id) {
    const section = document.getElementById(id);
    if (section?.tagName === "DETAILS") section.open = true;
    section?.scrollIntoView({ behavior: "smooth", block: "start" });
  }
  return (
    <nav className="profile-section-nav-v25" aria-label="Profile sections">
      {sections.map(([id, label]) => <button type="button" key={id} onClick={() => open(id)}>{label}</button>)}
    </nav>
  );
}
