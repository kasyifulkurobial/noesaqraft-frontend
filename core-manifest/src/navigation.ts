export interface NavigationItem {
  id: string;
  label: string;
  icon: string;
  path: string;
  order: number;
  parentId?: string;
  permissions?: string[];
  /** Another module this entry belongs to: the entry is offered only while that module is installed */
  requiresModule?: string;
  badge?: {
    text: string;
    color?: string;
  };
  children?: NavigationItem[];
}

export type ContextualMenuItem = NavigationItem;
