import 'package:appflowy/generated/flowy_svgs.g.dart';
import 'package:appflowy/generated/locale_keys.g.dart';
import 'package:appflowy/plugins/document/presentation/editor_plugins/actions/mobile_block_action_buttons.dart';
import 'package:appflowy/plugins/document/presentation/editor_plugins/base/selectable_svg_widget.dart';
import 'package:appflowy/plugins/document/presentation/editor_plugins/block_menu/block_menu_button.dart';
import 'package:appflowy_editor/appflowy_editor.dart';
import 'notion_equation_editor.dart';
import 'package:easy_localization/easy_localization.dart';
import 'package:flowy_infra_ui/flowy_infra_ui.dart';
import 'package:flowy_infra_ui/style_widget/hover.dart';
import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import 'package:universal_platform/universal_platform.dart';

class MathEquationBlockKeys {
  const MathEquationBlockKeys._();

  static const String type = 'math_equation';

  /// The content of a math equation block.
  ///
  /// The value is a String.
  static const String formula = 'formula';
}

Node mathEquationNode({
  String formula = '',
}) {
  final attributes = {
    MathEquationBlockKeys.formula: formula,
  };
  return Node(
    type: MathEquationBlockKeys.type,
    attributes: attributes,
  );
}

// defining the callout block menu item for selection
SelectionMenuItem mathEquationItem = SelectionMenuItem.node(
  getName: LocaleKeys.document_plugins_mathEquation_name.tr,
  iconBuilder: (editorState, onSelected, style) => SelectableSvgWidget(
    data: FlowySvgs.icon_math_eq_s,
    isSelected: onSelected,
    style: style,
  ),
  keywords: ['tex, latex, katex', 'math equation', 'formula'],
  nodeBuilder: (editorState, _) => mathEquationNode(),
  replace: (_, node) => node.delta?.isEmpty ?? false,
  updateSelection: (editorState, path, __, ___) {
    WidgetsBinding.instance.addPostFrameCallback((timeStamp) {
      if (editorState.isDisposed || !editorState.editable) return;
      final mathEquationState =
          editorState.getNodeAtPath(path)?.key.currentState;
      if (mathEquationState != null &&
          mathEquationState is MathEquationBlockComponentWidgetState) {
        mathEquationState.showEditingDialog();
      }
    });
    return null;
  },
);

class MathEquationBlockComponentBuilder extends BlockComponentBuilder {
  MathEquationBlockComponentBuilder({
    super.configuration,
  });

  @override
  BlockComponentWidget build(BlockComponentContext blockComponentContext) {
    final node = blockComponentContext.node;
    return MathEquationBlockComponentWidget(
      key: node.key,
      node: node,
      configuration: configuration,
      showActions: showActions(node),
      actionBuilder: (context, state) => actionBuilder(
        blockComponentContext,
        state,
      ),
      actionTrailingBuilder: (context, state) => actionTrailingBuilder(
        blockComponentContext,
        state,
      ),
    );
  }

  @override
  BlockComponentValidate get validate => (node) =>
      node.children.isEmpty &&
      node.attributes[MathEquationBlockKeys.formula] is String;
}

class MathEquationBlockComponentWidget extends BlockComponentStatefulWidget {
  const MathEquationBlockComponentWidget({
    super.key,
    required super.node,
    super.showActions,
    super.actionBuilder,
    super.actionTrailingBuilder,
    super.configuration = const BlockComponentConfiguration(),
  });

  @override
  State<MathEquationBlockComponentWidget> createState() =>
      MathEquationBlockComponentWidgetState();
}

class MathEquationBlockComponentWidgetState
    extends State<MathEquationBlockComponentWidget>
    with BlockComponentConfigurable {
  @override
  BlockComponentConfiguration get configuration => widget.configuration;

  @override
  Node get node => widget.node;

  String get formula =>
      widget.node.attributes[MathEquationBlockKeys.formula] as String;

  late final editorState = context.read<EditorState>();
  final ValueNotifier<bool> isHover = ValueNotifier(false);

  bool _dialogOpen = false;

  bool get _canEdit => !editorState.isDisposed && editorState.editable;

  @override
  void dispose() {
    isHover.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return InkWell(
      onHover: (value) => isHover.value = value,
      onTap: _canEdit ? showEditingDialog : null,
      child: _build(context),
    );
  }

  Widget _build(BuildContext context) {
    Widget child = Container(
      constraints: const BoxConstraints(minHeight: 52),
      decoration: BoxDecoration(
        color: formula.isNotEmpty
            ? Colors.transparent
            : Theme.of(context).colorScheme.surfaceContainerHighest,
        borderRadius: BorderRadius.circular(4),
      ),
      child: FlowyHover(
        style: HoverStyle(
          borderRadius: BorderRadius.circular(4),
        ),
        child: formula.isEmpty
            ? _buildPlaceholderWidget(context)
            : _buildMathEquation(context),
      ),
    );

    if (widget.showActions && widget.actionBuilder != null) {
      child = BlockComponentActionWrapper(
        node: node,
        actionBuilder: widget.actionBuilder!,
        actionTrailingBuilder: widget.actionTrailingBuilder,
        child: child,
      );
    }

    if (UniversalPlatform.isMobile) {
      child = MobileBlockActionButtons(
        node: node,
        editorState: editorState,
        child: child,
      );
    }

    child = Padding(
      padding: padding,
      child: child,
    );

    if (UniversalPlatform.isDesktopOrWeb) {
      child = Stack(
        children: [
          child,
          PositionedDirectional(
            end: 6,
            top: 12,
            child: ValueListenableBuilder<bool>(
              valueListenable: isHover,
              builder: (_, value, __) =>
                  value && _canEdit
                      ? _buildDeleteButton(context)
                      : const SizedBox.shrink(),
            ),
          ),
        ],
      );
    }

    return child;
  }

  Widget _buildPlaceholderWidget(BuildContext context) {
    return SizedBox(
      height: 52,
      child: Row(
        children: [
          const HSpace(10),
          FlowySvg(
            FlowySvgs.slash_menu_icon_math_equation_s,
            color: Theme.of(context).hintColor,
            size: const Size.square(24),
          ),
          const HSpace(10),
          Expanded(
            child: Text(
              LocaleKeys.document_plugins_mathEquation_addMathEquation.tr(),
              style: TextStyle(
                color: Theme.of(context).colorScheme.onSurfaceVariant,
              ),
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildMathEquation(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 36, vertical: 8),
      child: Center(
        child: NotionEquationPreview(formula: formula, fontSize: 20),
      ),
    );
  }

  Widget _buildDeleteButton(BuildContext context) {
    return MenuBlockButton(
      tooltip: LocaleKeys.button_delete.tr(),
      iconData: FlowySvgs.trash_s,
      onTap: () {
        if (!_canEdit) return;
        final current = editorState.getNodeAtPath(node.path);
        if (current == null || current.id != node.id) return;
        final transaction = editorState.transaction..deleteNode(current);
        editorState.apply(transaction);
      },
    );
  }

  Future<void> showEditingDialog() async {
    if (!mounted || !_canEdit || _dialogOpen) return;
    final originalId = node.id;
    final originalFormula = formula;
    _dialogOpen = true;
    try {
      final result = await showDialog<String>(
        context: context,
        builder: (dialogContext) => AlertDialog(
          scrollable: true,
          title: Text(
            LocaleKeys.document_plugins_mathEquation_editMathEquation.tr(),
          ),
          content: SizedBox(
            width: 420,
            child: NotionEquationEditor(
              initialText: originalFormula,
              onSubmit: (value) => Navigator.of(dialogContext).pop(value),
              onCancel: () => Navigator.of(dialogContext).pop(),
            ),
          ),
        ),
      );
      if (!mounted || !_canEdit || result == null ||
          result == originalFormula || !isValidNotionEquation(result)) {
        return;
      }
      final current = editorState.getNodeAtPath(node.path);
      if (current == null ||
          current.id != originalId ||
          current.type != MathEquationBlockKeys.type ||
          current.attributes[MathEquationBlockKeys.formula] != originalFormula) {
        return;
      }
      final transaction = editorState.transaction
        ..updateNode(current, {MathEquationBlockKeys.formula: result});
      await editorState.apply(transaction);
    } finally {
      _dialogOpen = false;
    }
  }
}
