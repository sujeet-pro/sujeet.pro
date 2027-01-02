import theme from './theme.json' with { type: 'json' };

export interface SectionConfig {
  /** Top-level content folder in the repo root (also the URL prefix). */
  dir: string;
  title: string;
  description: string;
}

export const spConfig = {
  prefix: 'sp',
  storageKey: 'sp-v9-prefs',
  siteUrl: 'https://sujeet.pro',
  repoUrl: 'https://github.com/sujeet-pro/sujeet.pro',
  notesUrl: 'https://notes.sujeet.pro',
  siteName: 'sujeet.pro',
  author: {
    name: 'Sujeet Jaiswal',
    handle: 'sujeet.pro',
    hashnodeProfileUrl: 'https://hashnode.com/@sujeetpro',
  },
  social: [
    { label: 'LinkedIn', url: 'https://www.linkedin.com/in/sujeetkrjaiswal/' },
    { label: 'GitHub', url: 'https://github.com/sujeet-pro' },
    { label: 'Hashnode', url: 'https://sujeet-pro.hashnode.dev' },
    { label: 'Dev.to', url: 'https://dev.to/sujeetpro' },
    { label: 'X', url: 'https://x.com/sujeetpro' },
    { label: 'Instagram', url: 'https://www.instagram.com/sujeet_pro/' },
  ],
  /**
   * Content sections, in navigation order. A section appears in the header and on the home page only once it has
   * at least one published post. Posts live at `<dir>/<up to 3 folder levels>/index.md`.
   */
  sections: [
    { dir: 'engineering', title: 'Engineering', description: 'Real-world tradeoffs, architecture notes, and technical deep-dives.' },
    { dir: 'leadership', title: 'Leadership', description: 'Decisions, teams, RFC habits, and lessons learned.' },
    { dir: 'life', title: 'Life', description: 'Dad life, kitchen experiments, and things learned away from a keyboard.' },
    { dir: 'fiction', title: 'Fiction', description: 'Short stories for the days when reality has too many Jira tickets.' },
    { dir: 'tom', title: 'Top of My Mind', description: 'Quick thoughts and rabbit holes.' },
  ] satisfies SectionConfig[],
  /** Max folder levels below a section root, including the post folder itself. */
  maxDepth: 3,
  theme: {
    defaultScheme: 'auto' as 'auto' | 'light' | 'dark',
    defaultContrast: 'default' as 'default' | 'high',
    defaultTextSize: 'default' as 'default' | 'large',
    singleKeyShortcutsEnabled: true, // WCAG 2.1.4: readers can switch single-key shortcuts off
    colors: theme,
  },
  shortcuts: {
    palette: 'mod+k',
    search: '/',
    commands: '>',
    help: '?',
    cycleTheme: 't',
    toggleAudio: 'p',
    seekBack: '[',
    seekForward: ']',
    nextSection: 'j',
    prevSection: 'k',
    copyAiPrompt: 'l',
    goHome: 'g h',
    goDrafts: 'g d',
  },
  analytics: {
    // Override via build env: PUBLIC_GA_MEASUREMENT_ID, PUBLIC_CF_ANALYTICS_TOKEN.
    gaMeasurementId: '',
    cloudflareBeaconToken: '',
    // Beacons only fire on this hostname, so branch previews (*.pages.dev) and localhost never send data.
    productionHost: 'sujeet.pro',
  },
} as const;

export type SpConfig = typeof spConfig;
