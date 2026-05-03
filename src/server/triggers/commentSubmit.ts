export function handleCommentSubmit(input: unknown): void {
  const comment = readRecord(input, 'comment');
  const author = readRecord(input, 'author');

  console.log(
    '[Lighthouse] CommentSubmit',
    JSON.stringify({
      id: readString(comment, 'id'),
      author: readString(author, 'name'),
      bodyPreview: readString(comment, 'body')?.slice(0, 40),
    }),
  );
}

function readRecord(input: unknown, key: string): Record<string, unknown> | undefined {
  if (!isRecord(input)) {
    return undefined;
  }

  const value = input[key];
  return isRecord(value) ? value : undefined;
}

function readString(input: unknown, key: string): string | undefined {
  if (!isRecord(input)) {
    return undefined;
  }

  const value = input[key];
  return typeof value === 'string' ? value : undefined;
}

function isRecord(input: unknown): input is Record<string, unknown> {
  return typeof input === 'object' && input !== null;
}
