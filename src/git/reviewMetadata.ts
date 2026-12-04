/**
 * Classifies fixed private roles in validated repository-relative Git paths.
 * ASCII case aliases are private on every platform; this neither normalizes
 * paths nor grants filesystem authority.
 */
export function isLocalReviewData(path: string): boolean {
  const reserved = path.replace(/[A-Z]/g, (letter) => letter.toLowerCase());
  return (
    reserved === ".selfreview/review.json" ||
    reserved === ".selfreview/comments.json" ||
    reserved === ".selfreview/review.lock" ||
    reserved.startsWith(".selfreview/recovery/") ||
    reserved.startsWith(".selfreview/sessions/") ||
    reserved === ".selfreview-safe-write-v1.anchor" ||
    reserved === ".selfreview/transactions-observed-v1" ||
    reserved.startsWith(".selfreview/transactions-observed-v1/") ||
    /^\.selfreview\/review\.json\.[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}\.tmp$/i.test(
      path,
    )
  );
}
