// Lets Node load the app's source modules in unit tests. They import siblings without an extension ('../config'), as the
// Next.js bundler allows; only relative specifiers without an extension are retried with .js and .ts.
export async function resolve(specifier, context, next) {
  try { return await next(specifier, context) } catch (error) {
    if (!/^\.{1,2}\//.test(specifier) || /\.[cm]?[jt]sx?(\?.*)?$/.test(specifier)) throw error
    for (const ext of ['.js', '.ts']) { try { return await next(specifier + ext, context) } catch { /* try the next one */ } }
    throw error
  }
}
