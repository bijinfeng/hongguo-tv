import { TextView } from 'nsh/base';

// The release pipeline opens notes with `## 本版更新`; the surfaces showing them already name the update.
const releaseHeading = /^\s*##\s+\u672c\u7248\u66f4\u65b0[ \t]*(?:\r?\n|$)+/;

function withoutReleaseHeading(notes: string): string {
  return notes.replace(releaseHeading, '');
}

/** NSH's reader renders the Markdown published in the GitHub Release. */
export function ReleaseNotes(props: { notes?: string | null; hideHeading?: boolean }) {
  const markdown = () =>
    props.hideHeading ? withoutReleaseHeading(props.notes ?? '') : (props.notes ?? '');
  return (
    <TextView
      testID='release-notes'
      markdown={markdown()}
      selectable
      links='open'
      class='gap-2 text-sm leading-5 text-muted-foreground'
      classes={{
        heading: 'text-foreground',
        heading2: 'text-base',
        heading3: 'text-sm',
        strong: 'text-foreground',
      }}
    />
  );
}
