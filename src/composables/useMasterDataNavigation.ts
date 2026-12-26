import { useRouter } from 'vue-router';
import { useModuleRegistryStore } from '@/stores/moduleRegistry';
import { useWorkspaceStore } from '@/stores/workspace';
import { useTabNavigation } from './useTabNavigation';

const PRODUCT_HOST_APPS = ['sales', 'purchase', 'inventory', 'pos', 'manufacturing', 'invoicing'] as const;

/**
 * Universal Master Data Navigation Composable
 * Provides standard, tab-aware navigation to Contacts and Products across all ERP modules.
 */
export function useMasterDataNavigation() {
  const router = useRouter();
  const openContacts = useTabNavigation('contacts');
  const workspace = useWorkspaceStore();
  const moduleRegistry = useModuleRegistryStore();

  function resolveProductHost(): string {
    const cur = workspace.getActiveTab().appId;
    if (cur && cur !== 'workspace' && cur !== 'products') return cur;
    for (const candidate of PRODUCT_HOST_APPS) {
      if (moduleRegistry.isModuleInstalled(candidate)) return candidate;
    }
    return 'workspace';
  }

  /**
   * Opens the contact/customer/vendor detail view in a dedicated workspace tab.
   */
  function openContact(id: string | null | undefined, name?: string | null) {
    if (!id) return;
    openContacts(
      `/contacts/${id}`,
      name || 'Contact',
      'mdi-card-account-phone-outline',
      'contact-detail',
      id,
    );
  }

  /**
   * Opens the product detail view inside the currently active host module tab (or first installed product-capable app).
   */
  function openProduct(id: string | null | undefined, name?: string | null) {
    if (!id) return;
    const hostApp = resolveProductHost();
    const path = `/products/${id}`;
    if (hostApp !== 'workspace') moduleRegistry.setActiveModule(hostApp);
    workspace.openTab(
      {
        moduleId: hostApp,
        viewId: 'product-detail',
        recordId: id,
        title: name || 'Product',
        icon: 'mdi-package-variant-closed',
        path,
        closable: true,
      },
      { root: true },
    );
    router.push(path);
  }

  return {
    openContact,
    openProduct,
  };
}
