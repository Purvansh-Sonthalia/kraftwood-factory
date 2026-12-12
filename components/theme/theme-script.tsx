import { DEFAULT_THEME, THEME_STORAGE_KEY } from "@/lib/theme/constants";

/** Runs before paint to avoid light flash when dark mode is saved. */
export function ThemeScript() {
  const script = `
(function(){
  var k=${JSON.stringify(THEME_STORAGE_KEY)};
  var d=${JSON.stringify(DEFAULT_THEME)};
  try {
    var m=localStorage.getItem(k);
    if(m==='dark'){
      document.documentElement.classList.add('dark');
      document.documentElement.style.colorScheme='dark';
    } else {
      document.documentElement.classList.remove('dark');
      document.documentElement.style.colorScheme='light';
    }
  } catch(e) {
    document.documentElement.classList.remove('dark');
    document.documentElement.style.colorScheme=d;
  }
})();
`;
  return <script dangerouslySetInnerHTML={{ __html: script }} />;
}
