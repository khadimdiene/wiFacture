export type InvoiceStatus = 'payée' | 'envoyée' | 'brouillon' | 'en retard' | 'annulée';

export interface Client {
  id: string;
  name: string;
  email: string;
  phone: string;
  address: string;
  type?: string;
}

export interface InvoiceItem {
  id: string;
  description: string;
  quantity: number;
  unitPrice: number;
  total: number;
}

export interface Invoice {
  id: string;
  reference: string;
  clientId: string; 
  customer: string; 
  salesman: string;
  amount: number;
  subtotal: number;
  taxAmount: number;
  date: string; 
  dueDate: string;
  invoiceNumber: string | null;
  status: InvoiceStatus;
  /** Facture, Devis ou Bon de commande. */
  documentType?: string;
  /** Nom de la boutique, affiché en vue « Toutes les boutiques ». */
  storeName?: string;
  items: InvoiceItem[];
}

export interface Product {
  id: string;
  store_id: string;
  name: string;
  sku: string | null;
  category: string | null;
  price: number;
  /** Prix de gros facultatif (null = vendu seulement au détail). */
  wholesale_price?: number | null;
  cost_price: number;
  stock: number;
  min_stock: number;
  track_stock: boolean;
  is_active: boolean;
  images?: string[];
}
