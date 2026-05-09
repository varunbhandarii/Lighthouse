export interface SuggestedRemovalReason {
  title: string;
  message: string;
}

export const SUGGESTED_REASONS: SuggestedRemovalReason[] = [
  {
    title: 'Suspected AI-generated content',
    message:
      'Your {kind} was removed because it shows characteristics ' +
      'of AI-generated text. If you wrote this yourself, please ' +
      'contact the mod team via modmail with context.',
  },
  {
    title: 'Low-effort content (AI-suspected)',
    message:
      'Your {kind} was removed for being low-effort. Posts and ' +
      'comments here should reflect personal thought and ' +
      'engagement, not AI-generated boilerplate.',
  },
];

export function renderRemovalReasonMessage(template: string, kind: 'post' | 'comment'): string {
  return template.replaceAll('{kind}', kind);
}
