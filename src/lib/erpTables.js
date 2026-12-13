// Rutas de datos del ERP compartidas por el cliente y la configuración de Vercel.
export const erpTables = [
  'profiles', 'companies', 'products', 'categories', 'inventory_movements',
  'sales', 'quotes', 'clients', 'purchases', 'suppliers', 'plan_requests', 'assistant_usage',
]

// Solo se publican rutas exactas de las funciones usadas por el ERP.
export const erpProcedures = [
  'create_sale_atomic', 'void_sale_atomic', 'create_purchase_atomic', 'receive_purchase_atomic',
  'create_movement_atomic', 'update_movement_atomic', 'delete_movement_atomic', 'adjust_product_stock',
  'create_company', 'check_email_registered', 'add_user_to_my_company', 'remove_user_from_my_company',
]
