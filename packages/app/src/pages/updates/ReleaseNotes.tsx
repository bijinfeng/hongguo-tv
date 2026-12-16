import { TextView } from 'nsh/base';

/** NSH's reader renders the exact Markdown published in the GitHub Release. */
export function ReleaseNotes(props: { notes?: string | null }) {
  return (
    <TextView
      testID="release-notes"
      markdown={props.notes ?? ''}
      selectable
      links="open"
      class="gap-2 text-base leading-6 text-muted-foreground"
      classes={{
        heading: 'text-foreground',
        heading2: 'text-lg',
        heading3: 'text-base',
        strong: 'text-foreground',
      }}
    />
  );
}
