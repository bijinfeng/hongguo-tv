; Inno Setup preprocessor fragment passed with `ISCC.exe /J`. NSH writes a single-language
; script and Inno 7 bundles the official Simplified Chinese translation, so this adds the
; languages without touching the generated script.
; https://jrsoftware.org/ishelp/topic_languagessection.htm

[Setup]
ShowLanguageDialog=auto

[Languages]
Name: english; MessagesFile: compiler:Default.isl
Name: chinesesimplified; MessagesFile: compiler:Default.isl,compiler:Languages\ChineseSimplified.isl
