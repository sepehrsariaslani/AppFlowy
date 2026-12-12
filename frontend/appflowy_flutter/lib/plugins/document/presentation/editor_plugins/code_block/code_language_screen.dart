import 'package:flutter/material.dart';

import 'package:appflowy/generated/locale_keys.g.dart';
import 'package:appflowy/mobile/presentation/base/app_bar/app_bar.dart';
import 'package:appflowy/plugins/document/presentation/editor_plugins/base/string_extension.dart';
import 'package:appflowy_editor_plugins/appflowy_editor_plugins.dart';
import 'package:easy_localization/easy_localization.dart';
import 'package:go_router/go_router.dart';

import 'code_language_search.dart';

class CodeLanguagePickerArguments {
  const CodeLanguagePickerArguments({required this.languages, this.selectedLanguage});

  final List<String> languages;
  final String? selectedLanguage;
}

class MobileCodeLanguagePickerScreen extends StatefulWidget {
  const MobileCodeLanguagePickerScreen({super.key, this.arguments});

  static const routeName = '/code_language_picker';
  final CodeLanguagePickerArguments? arguments;

  @override
  State<MobileCodeLanguagePickerScreen> createState() =>
      _MobileCodeLanguagePickerScreenState();
}

class _MobileCodeLanguagePickerScreenState extends State<MobileCodeLanguagePickerScreen> {
  final _query = TextEditingController();

  @override
  void dispose() {
    _query.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final languages = CodeLanguageSearch(
      widget.arguments?.languages ?? defaultCodeBlockSupportedLanguages,
    ).filter(_query.text);
    final selected = CodeLanguageSearch.indexOf(
      languages, widget.arguments?.selectedLanguage,
    );
    final colors = Theme.of(context).colorScheme;
    return Scaffold(
      appBar: FlowyAppBar(titleText: LocaleKeys.titleBar_language.tr()),
      body: SafeArea(
        child: Column(
          children: [
            Padding(
              padding: const EdgeInsetsDirectional.fromSTEB(16, 8, 16, 8),
              child: TextField(
                controller: _query,
                onChanged: (_) => setState(() {}),
                decoration: InputDecoration(
                  hintText: LocaleKeys.document_codeBlock_searchLanguageHint.tr(),
                  prefixIcon: const Icon(Icons.search),
                  suffixIcon: _query.text.isEmpty ? null : IconButton(
                    tooltip: MaterialLocalizations.of(context).deleteButtonTooltip,
                    onPressed: () => setState(_query.clear),
                    icon: const Icon(Icons.close),
                  ),
                ),
              ),
            ),
            Expanded(
              child: languages.isEmpty
                  ? Center(child: Text(
                      LocaleKeys.inlineActions_noResults.tr(),
                      style: TextStyle(color: colors.onSurfaceVariant),
                    ),)
                  : ListView.builder(
                      itemCount: languages.length,
                      itemBuilder: (context, index) {
                        final language = languages[index];
                        return Semantics(
                          selected: selected == index,
                          child: ListTile(
                            title: Text(language.capitalize()),
                            selected: selected == index,
                            trailing: selected == index
                                ? Icon(Icons.check, color: colors.primary)
                                : null,
                            onTap: () => context.pop(language),
                          ),
                        );
                      },
                    ),
            ),
          ],
        ),
      ),
    );
  }
}
