import { readFile, readdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { root } from '../src/process.mjs';

test('UI implementation imports owners without cycling through its public entry', async () => {
  const src = resolve(root, 'packages/ui/src');
  for (const name of await readdir(src)) {
    if (!/\.tsx?$/.test(name) || name === 'index.tsx') continue;
    const text = await readFile(resolve(src, name), 'utf8');
    assert.doesNotMatch(text, /from\s+['"](?:\.\/index|@hongguo\/ui)['"]/, name);
    assert.doesNotMatch(
      text,
      /from\s+['"](?:@hongguo\/(?:app|core-client|contracts)|node:|react(?:\/|['"]))/,
      name,
    );
  }
});

test('apps draw the same Lucide set through nsh-icon-lucide', async () => {
  for (const app of ['desktop', 'tv', 'harness']) {
    const manifest = JSON.parse(await readFile(resolve(root, 'apps', app, 'nsh.json'), 'utf8'));
    const lock = JSON.parse(await readFile(resolve(root, 'apps', app, 'nsh.lock'), 'utf8'));
    for (const name of ['nsh-icon', 'nsh-icon-lucide']) {
      assert.equal(manifest.dependencies[name], '=0.2.3', `${app}: ${name}`);
      const entry = lock.packages.find((item) => item.name === name);
      assert.equal(entry.version, '0.2.3', `${app}: ${name}`);
      assert.equal(entry.source, 'crates.io', `${app}: ${name}`);
      assert.equal(entry.path, undefined, `${app}: ${name} must use the published package`);
    }
  }
});

test('icons reach the UI only as imported constants, never as a name table', async () => {
  // A name→glyph table is a second source of truth for what ships: it can list icons no
  // page uses, and a computed lookup would defeat NSH's import-time pruning.
  // Passing a name to the icon component (rather than a constant) is what the rule forbids.
  const nameToIcon =
    /<(?:Icon|CinemaButton|CinemaStageAction|CinemaEpisodeButton)\b[^>]*\b(?:icon|name)=(?:"[a-z0-9-]+"|'[a-z0-9-]+'|\{\s*['"][a-z0-9-]+['"])/;
  for (const directory of [
    'packages/ui/src',
    'packages/ui/dev',
    'packages/app/src',
    'packages/app/test',
  ]) {
    const source = resolve(root, directory);
    for (const name of await readdir(source, { recursive: true })) {
      if (!/\.tsx?$/.test(name)) continue;
      assert.doesNotMatch(
        await readFile(resolve(source, name), 'utf8'),
        nameToIcon,
        `${directory}/${name} passes an icon name instead of a constant`,
      );
    }
  }
});

test('every text style that sets a font size also sets its line height', async () => {
  // A label measured only by its font size takes the host's default line box: measured on the web
  // host that is about 1.14x, against the 1.5 the type roles declare, so a 14pt label stood 16px
  // tall in a control and 21px in a `UiText`. The rule is checked here because it had already
  // spread to nineteen sites in eleven files without anything going red.
  const src = resolve(root, 'packages/ui/src');
  const violations = [];
  for (const name of await readdir(src)) {
    if (!/\.tsx?$/.test(name)) continue;
    const lines = (await readFile(resolve(src, name), 'utf8')).split('\n');
    for (const [index, line] of lines.entries()) {
      if (!line.includes('fontSize:')) continue;
      // Token-name maps (`fontSize: 'control-md-font'`) and signatures (`fontSize: number`) are
      // not styles; a style always assigns an expression, not a bare quoted name or a type.
      if (/fontSize:\s*['"][a-z-]+['"],?\s*$/.test(line)) continue;
      if (/fontSize:\s*(number|string)\b/.test(line)) continue;
      // A style object is short: look ahead a few lines for the matching line height, and stop at
      // the closing brace so one object's line height cannot satisfy its neighbour.
      const window = lines.slice(index, index + 5).join('\n');
      const untilClose = window.split('}')[0];
      if (!untilClose.includes('lineHeight')) violations.push(`${name}:${index + 1}`);
    }
  }
  assert.deepEqual(violations, [], `styles missing lineHeight: ${violations.join(', ')}`);
});

test('official basics are imported directly without forwarding or duplicate local components', async () => {
  const src = resolve(root, 'packages/ui/src');
  const files = await readdir(src);
  const removed = [
    'icon',
    'button',
    'checkbox',
    'switch',
    'select',
    'tabs',
    'choice-group',
    'segmented',
    'field',
    'pagination',
    'slider',
    'text-input',
    'choice',
    'select-focus',
  ];
  for (const name of removed)
    assert.ok(!files.includes(`${name}.tsx`), `${name} must use the official component`);
  const forward =
    /export\s+(?:type\s+)?(?:\*|\{[\s\S]*?\})\s+from\s+['"]nsh(?:\/base|-longbridge)?['"]/;
  const duplicate =
    /export\s+(?:function|class)\s+(?:Button|IconButton|Input|TextInput|Checkbox|Switch|Select|Tabs|Field|Slider|Pagination|Avatar|Badge|Card|Separator|Spinner|Skeleton|Progress|Dialog|Popover|Menu|Tooltip|Toast)\b/;
  for (const file of files.filter((file) => /\.tsx?$/.test(file))) {
    const text = await readFile(resolve(src, file), 'utf8');
    assert.doesNotMatch(text, forward, `${file} must not re-export nsh-longbridge`);
    assert.doesNotMatch(text, duplicate, file);
  }
  const official = new Set(
    [
      'Accordion AccordionItem AccordionPanel AccordionTrigger Alert AlertAction AlertDescription AlertDialog',
      'AlertDialogAction AlertDialogCancel AlertDialogContent AlertDialogDescription AlertDialogFooter AlertDialogHeader',
      'AlertDialogMedia AlertDialogTitle AlertTitle Avatar AvatarBadge AvatarGroup AvatarGroupCount Badge Breadcrumb',
      'BreadcrumbEllipsis BreadcrumbItem BreadcrumbLink BreadcrumbList BreadcrumbPage BreadcrumbSeparator Button ButtonGroup',
      'ButtonGroupSeparator ButtonGroupText Calendar Card CardAction CardContent CardDescription CardFooter CardHeader CardTitle',
      'Checkbox Combobox Command CommandDialog ContextMenu DataTable DatePicker Dialog DialogClose DialogContent',
      'DialogDescription DialogFooter DialogHeader DialogTitle DropdownMenu DropdownMenuCheckboxItem DropdownMenuGroup',
      'DropdownMenuItem DropdownMenuLabel DropdownMenuRadioGroup DropdownMenuRadioItem DropdownMenuSeparator',
      'DropdownMenuShortcut DropdownMenuSub DropdownMenuSubTrigger Empty EmptyContent EmptyDescription EmptyHeader EmptyMedia',
      'EmptyTitle Field FieldContent FieldDescription FieldError FieldGroup FieldLabel FieldLegend FieldSeparator FieldSet FieldTitle',
      'HoverCard Icon Input InputGroup InputGroupAddon InputGroupButton InputGroupPasswordToggle InputRef Kbd KbdGroup Label',
      'NumberInput Pagination Popover PopoverDescription PopoverHeader PopoverTitle Progress RadioGroup RadioGroupItem',
      'ResizablePanel ResizablePanelGroup ScrollArea Select SelectionBar SelectionBarAction SelectionBarSeparator Separator Sheet',
      'SheetClose SheetContent SheetDescription SheetFooter SheetHeader SheetTitle Shimmer Skeleton Slider Spinner Stepper StepperItem',
      'Switch Table TableBody TableCaption TableCell TableFooter TableHead TableHeader TableRow Tabs TabsClose TabsContent TabsList',
      'TabsTrigger Textarea TextView ThemeScope TimeField Toaster ToasterOutlet Toggle ToggleGroup ToggleGroupItem Tooltip Tree',
    ].flatMap((names) => names.split(' ')),
  );
  const consumers = [
    'packages/app/src',
    'packages/app/test',
    'packages/ui/dev',
    'packages/ui/test',
    'apps',
  ];
  const forwarded = [];
  for (const directory of consumers) {
    const source = resolve(root, directory);
    for (const name of await readdir(source, { recursive: true })) {
      if (!/\.tsx?$/.test(name) || /(?:^|[\\/])\.nsh(?:[\\/]|$)/.test(name)) continue;
      const text = await readFile(resolve(source, name), 'utf8');
      for (const match of text.matchAll(
        /import\s+(?:type\s+)?\{([^}]*)\}\s+from\s+['"]([^'"]+)['"]/g,
      )) {
        const [, imports, specifier] = match;
        const projectEntry =
          specifier === '@hongguo/ui' ||
          ((directory === 'packages/ui/dev' || directory === 'packages/ui/test') &&
            /^\.\.\/src(?:\/index(?:\.tsx)?)?$/.test(specifier));
        if (!projectEntry) continue;
        for (const item of imports.split(',')) {
          const imported = item
            .trim()
            .replace(/^type\s+/, '')
            .split(/\s+as\s+/)[0]
            .trim();
          if (official.has(imported))
            forwarded.push(`${directory}/${name}: ${imported} must come from the official entry`);
        }
      }
    }
  }
  assert.deepEqual(forwarded, [], forwarded.join('\n'));
});
