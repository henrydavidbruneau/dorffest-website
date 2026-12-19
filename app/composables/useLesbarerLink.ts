// Link in Umlaut-Schreibweise zeigen (siehe shared/utils/link.ts)
export function useLesbarerLink() {
  const { public: { siteUrl } } = useRuntimeConfig()
  return (url: string) => lesbarerLink(url, siteUrl)
}
