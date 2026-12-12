import type { PageLinkCatalog } from '@cluion/sigil-core'

export function createDemoLinkCatalog(language: 'zh' | 'en', failFirst: boolean): PageLinkCatalog {
  const t = (zh: string, en: string) => (language === 'zh' ? zh : en)
  let unavailable = failFirst
  return {
    async list() {
      if (unavailable) {
        unavailable = false
        throw new Error('Catalog unavailable')
      }
      return [
        {
          title: t('活動資訊', 'Workshop information'),
          url: 'https://example.org/workshop?day=1',
          sections: [
            { anchor: '交通方式', title: t('交通資訊', 'Getting here') },
            { anchor: 'materials', title: t('材料清單', 'Materials checklist') },
          ],
        },
        { title: t('報名表', 'Registration'), url: '/registration' },
        { title: 'Invalid catalog URL', url: '//external.example' },
      ]
    },
  }
}
