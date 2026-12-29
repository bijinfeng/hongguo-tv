import { t } from 'nsh/i18n';
import { Notice } from '../../../ui/src/mobile';
import { createHomeCatalogSection, type HomeCatalogSection } from '../pages/home/CatalogSection';
import { type ContinueRail, createContinueRail } from '../pages/home/ContinueSection';

export { createContinueRail, createHomeCatalogSection };
export type { ContinueRail, HomeCatalogSection };

/** Mobile Home leaf for catalog failures; shared data stays neutral. */
export function CatalogFailure(props: { section: HomeCatalogSection }) {
  return (
    <Notice
      title={t('home.catalog.failedTitle')}
      message={props.section.failure()}
      error
      retry={props.section.retry}
      testID='home-catalog-retry'
    />
  );
}

/** Mobile Home leaf for continue-rail failures; navigation restore stays in the caller. */
export function ContinueFailure(props: { rail: ContinueRail }) {
  return (
    <Notice
      title={t('home.continue.failedTitle')}
      message={props.rail.failure()}
      error
      retry={props.rail.retry}
      testID='home-continue-retry'
    />
  );
}
