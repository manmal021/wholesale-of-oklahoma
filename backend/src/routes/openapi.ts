type Method = 'get' | 'post' | 'put' | 'patch' | 'delete';
type Auth = 'admin' | 'customer' | 'webhook';
type Schema = {
  type: 'object' | 'string' | 'number' | 'integer' | 'boolean' | 'array';
  format?: string;
  description?: string;
  properties?: Record<string, Schema>;
  required?: string[];
  items?: Schema;
  additionalProperties?: boolean;
};
type Query = { name: string; required?: boolean; description?: string };
type Route = {
  method: Method;
  paths: string[];
  summary: string;
  auth?: Auth;
  body?: Schema;
  bodyRequired?: boolean;
  query?: Query[];
  description?: string;
  responseType?: 'pdf' | 'document' | 'redirect' | 'html';
};

const text: Schema = { type: 'string' };
const number: Schema = { type: 'number' };
const integer: Schema = { type: 'integer' };
const boolean: Schema = { type: 'boolean' };
const object = (properties: Record<string, Schema> = {}, required?: string[]): Schema => ({
  type: 'object',
  properties,
  additionalProperties: true,
  ...(required ? { required } : {}),
});
const list = (items: Schema): Schema => ({ type: 'array', items });
const query = (...names: string[]): Query[] => names.map(name => ({ name }));
const applicationPaths = (suffix = '') => [
  `/api/admin/applications/{id}${suffix}`,
  `/api/admin/customer-applications/{id}${suffix}`,
  `/api/admin/customers/{id}${suffix}`,
];

const routes: Route[] = [
  { method: 'get', paths: ['/api/health'], summary: 'Check API health and integration configuration' },
  { method: 'get', paths: ['/api/admin/email-status'], summary: 'Get email provider status', auth: 'admin' },
  { method: 'post', paths: ['/api/admin/email-test'], summary: 'Send a real test email', auth: 'admin' },
  { method: 'get', paths: ['/api/zoho/auth-url'], summary: 'Get or redirect to the Zoho authorization URL', query: query('format'), responseType: 'redirect' },
  { method: 'get', paths: ['/api/zoho/callback'], summary: 'Complete Zoho OAuth authorization', query: [{ name: 'code', required: true }, ...query('format', 'error', 'error_description')], responseType: 'html' },
  { method: 'post', paths: ['/api/zoho/exchange'], summary: 'Exchange a Zoho authorization code', body: object({ code: text }, ['code']), bodyRequired: true },
  { method: 'get', paths: ['/api/zoho/status'], summary: 'Get Zoho connection status' },
  { method: 'get', paths: ['/api/inventory'], summary: 'List and filter inventory', query: query('search', 'category', 'brand', 'availability', 'price_range', 'sort_by', 'page', 'limit') },
  { method: 'get', paths: ['/api/inventory/meta'], summary: 'Get inventory filter metadata' },
  { method: 'get', paths: ['/api/inventory/admin/status'], summary: 'Get inventory synchronization status', auth: 'admin' },
  { method: 'post', paths: ['/api/inventory/sync'], summary: 'Refresh inventory from Zoho', auth: 'admin' },
  { method: 'post', paths: ['/api/inventory/admin/reconcile-prices'], summary: 'Reconcile catalog prices with Zoho', auth: 'admin' },
  { method: 'get', paths: ['/api/inventory/admin/zoho-export'], summary: 'Get a page of Zoho inventory', auth: 'admin', query: query('page', 'per_page') },
  { method: 'post', paths: ['/api/inventory/settings'], summary: 'Update inventory settings', auth: 'admin', body: object({ display_mode: text, hide_out_of_stock: boolean, low_stock_threshold: number, allow_backorders: boolean }) },
  { method: 'put', paths: ['/api/inventory/admin/products/{id}'], summary: 'Update storefront stock and prices', auth: 'admin', body: object({ localStockQuantity: integer, wholesalePrice: number, retailPrice: number }, ['localStockQuantity', 'wholesalePrice', 'retailPrice']), bodyRequired: true },
  { method: 'post', paths: ['/api/inventory/webhook'], summary: 'Receive a Zoho inventory webhook', auth: 'webhook', body: object() },
  { method: 'get', paths: ['/api/inventory/{id}'], summary: 'Get an inventory item by ID or SKU' },
  { method: 'post', paths: ['/api/inventory/orders'], summary: 'Submit an inventory order', body: object({ customerName: text, businessName: text, email: text, phone: text, notes: text, lineItems: list(object()), items: list(object()), fulfillmentMethod: text, deliveryAddress: object(), deliveryInfo: object(), requestedPickupDate: text, requestedPickupTime: text, customerAddress: object(), identityDocument: object(), guestOrder: boolean }), description: 'Guest and authenticated orders are subject to different account and validation rules.' },
  { method: 'get', paths: ['/api/inventory/zoho-config'], summary: 'Get inventory Zoho settings', auth: 'admin' },
  { method: 'post', paths: ['/api/inventory/zoho-config'], summary: 'Update inventory Zoho settings', auth: 'admin', body: object({ clientId: text, clientSecret: { type: 'string', format: 'password' }, refreshToken: { type: 'string', format: 'password' }, organizationId: text, dc: text }) },
  { method: 'post', paths: ['/api/chat'], summary: 'Send a message to the assistant', body: object({ message: text, history: list(object()) }, ['message']), bodyRequired: true },
  { method: 'post', paths: ['/api/auth/login'], summary: 'Log in and create a session', body: object({ email: text, password: { type: 'string', format: 'password' } }, ['email', 'password']), bodyRequired: true },
  { method: 'post', paths: ['/api/auth/logout'], summary: 'Log out and revoke the current session' },
  { method: 'get', paths: ['/api/auth/me'], summary: 'Get the current session or visitor status' },
  { method: 'get', paths: ['/api/auth/verify-token'], summary: 'Verify an activation or reset token', query: [{ name: 'token', required: true }, ...query('type')] },
  { method: 'post', paths: ['/api/auth/activate'], summary: 'Activate an account', body: object({ token: text, password: { type: 'string', format: 'password' } }, ['token', 'password']), bodyRequired: true },
  { method: 'post', paths: ['/api/auth/forgot-password'], summary: 'Request a password reset email', body: object({ email: text, role: text }, ['email']), bodyRequired: true },
  { method: 'post', paths: ['/api/auth/admin/request-activation'], summary: 'Request an administrator activation email', body: object({ email: text }, ['email']), bodyRequired: true },
  { method: 'post', paths: ['/api/admin/invite'], summary: 'Invite an administrator', auth: 'admin', body: object({ email: text, contactName: text, phone: text }, ['email']), bodyRequired: true },
  { method: 'post', paths: ['/api/auth/reset-password'], summary: 'Reset a password with a token', body: object({ token: text, password: { type: 'string', format: 'password' }, newPassword: { type: 'string', format: 'password' } }, ['token']), bodyRequired: true, description: 'Provide either password or newPassword.' },
  { method: 'post', paths: ['/api/wholesale/upload'], summary: 'Upload a base64-encoded document', body: object({ fileBase64: text, filename: text, documentType: text }, ['fileBase64', 'filename']), bodyRequired: true, description: 'Accepts PDF, JPEG, PNG, or WebP files up to 10 MB.' },
  { method: 'get', paths: ['/api/wholesale/documents/{id}'], summary: 'Download a private document', auth: 'admin', responseType: 'document' },
  { method: 'post', paths: ['/api/wholesale/apply'], summary: 'Submit a wholesale application', body: object({ businessName: text, dba: text, contactFirstName: text, contactLastName: text, contactName: text, email: text, phone: text, fein: text, licenseNumber: text, businessType: text, address: object({ street: text, city: text, state: text, zip: text }, ['street', 'city', 'state', 'zip']), website: text, notes: text, ageCertified: boolean, taxExemptCertified: boolean, documents: list(object({ type: text, id: text, filename: text })) }, ['businessName', 'email', 'phone', 'fein', 'address', 'ageCertified', 'documents']), bodyRequired: true, description: 'Requires a contact name and a sales tax permit or resale certificate in documents.' },
  { method: 'get', paths: ['/api/wholesale/status'], summary: 'Look up an application by ID and email', query: [{ name: 'id', description: 'Application ID; applicationId is also accepted.' }, { name: 'applicationId' }, { name: 'email', required: true }] },
  { method: 'get', paths: ['/api/admin/stats'], summary: 'Get administrative dashboard statistics', auth: 'admin' },
  { method: 'post', paths: ['/api/admin/purge-data'], summary: 'Permanently purge customer and portal data', auth: 'admin', description: 'Destructive operation: removes customer applications, accounts, orders, inventory mismatches, and audit logs.' },
  { method: 'get', paths: ['/api/admin/applications', '/api/wholesale/admin/applications'], summary: 'List wholesale applications', auth: 'admin', query: query('status', 'search') },
  { method: 'get', paths: ['/api/admin/customers'], summary: 'List customers and applications', auth: 'admin', query: query('status', 'search') },
  { method: 'get', paths: applicationPaths(), summary: 'Get a customer or application', auth: 'admin' },
  { method: 'get', paths: ['/api/admin/applications/{id}/pdf', '/api/admin/customer-applications/{id}/pdf', '/api/wholesale/applications/{id}/pdf'], summary: 'Get an application PDF', auth: 'admin', responseType: 'pdf' },
  { method: 'post', paths: ['/api/admin/applications/{id}/resend-email', '/api/admin/customer-applications/{id}/resend-email'], summary: 'Resend an application notification', auth: 'admin' },
  { method: 'post', paths: applicationPaths('/approve'), summary: 'Approve an application', auth: 'admin', body: object() },
  { method: 'patch', paths: applicationPaths('/approve'), summary: 'Approve an application', auth: 'admin', body: object() },
  { method: 'post', paths: [...applicationPaths('/reject'), ...applicationPaths('/deny')], summary: 'Reject an application', auth: 'admin', body: object({ reason: text }) },
  { method: 'patch', paths: [...applicationPaths('/reject'), ...applicationPaths('/deny')], summary: 'Reject an application', auth: 'admin', body: object({ reason: text }) },
  { method: 'patch', paths: applicationPaths('/status'), summary: 'Update a customer or application status', auth: 'admin', body: object({ status: text, reason: text }, ['status']), bodyRequired: true },
  { method: 'post', paths: ['/api/admin/customers/{id}/suspend'], summary: 'Suspend a customer', auth: 'admin', body: object({ reason: text }) },
  { method: 'post', paths: ['/api/admin/customers/{id}/reactivate'], summary: 'Reactivate a customer', auth: 'admin' },
  { method: 'delete', paths: ['/api/admin/applications/{id}', '/api/admin/customer-applications/{id}'], summary: 'Delete an application', auth: 'admin' },
  { method: 'delete', paths: ['/api/admin/customers/{id}'], summary: 'Delete a customer and associated login', auth: 'admin' },
  { method: 'post', paths: applicationPaths('/reset-password'), summary: 'Generate a customer password', auth: 'admin' },
  { method: 'post', paths: applicationPaths('/send-credentials'), summary: 'Send customer credentials by email', auth: 'admin' },
  { method: 'post', paths: ['/api/admin/customers/{id}/generate-activation'], summary: 'Generate a customer activation link', auth: 'admin' },
  { method: 'get', paths: ['/api/admin/audit-logs'], summary: 'List audit logs', auth: 'admin' },
  { method: 'get', paths: ['/api/inventory/admin/images'], summary: 'List product image review records', auth: 'admin' },
  { method: 'post', paths: ['/api/inventory/admin/images/review'], summary: 'Review a product image', auth: 'admin', body: object({ productId: text, action: text, imageUrl: text, notes: text }), bodyRequired: true },
  { method: 'get', paths: ['/api/fulfillment/config'], summary: 'Get fulfillment configuration' },
  { method: 'get', paths: ['/api/checkout/tax-settings'], summary: 'Get checkout tax settings' },
  { method: 'get', paths: ['/api/admin/tax-settings'], summary: 'Get administrative tax settings', auth: 'admin' },
  { method: 'put', paths: ['/api/admin/tax-settings'], summary: 'Update tax settings', auth: 'admin', body: object({ stateTaxRate: number, localTaxRate: number, enabled: boolean }) },
  { method: 'post', paths: ['/api/fulfillment/validate-delivery'], summary: 'Validate a delivery address and calculate fees', body: object({ address: object({ streetAddress: text, city: text, state: text, zipCode: text }, ['streetAddress', 'city', 'state', 'zipCode']), subtotal: number }, ['address']), bodyRequired: true },
  { method: 'get', paths: ['/api/customer/profile'], summary: 'Get the current customer profile', auth: 'customer' },
  { method: 'get', paths: ['/api/customer/addresses'], summary: 'List customer addresses', auth: 'customer' },
  { method: 'post', paths: ['/api/customer/addresses'], summary: 'Add a customer address', auth: 'customer', body: object({ label: text, recipientName: text, streetAddress: text, suiteUnit: text, street: text, unit: text, city: text, state: text, zipCode: text, zip: text, phone: text, deliveryInstructions: text, isDefaultDelivery: boolean, isDefault: boolean, type: text }), bodyRequired: true },
  { method: 'put', paths: ['/api/customer/addresses/{id}'], summary: 'Update a customer address', auth: 'customer', body: object(), bodyRequired: true },
  { method: 'delete', paths: ['/api/customer/addresses/{id}'], summary: 'Delete a customer address', auth: 'customer' },
  { method: 'post', paths: ['/api/customer/addresses/{id}/set-default'], summary: 'Set the default delivery address', auth: 'customer' },
  { method: 'get', paths: ['/api/customer/orders'], summary: 'List the current customer orders', auth: 'customer' },
  { method: 'get', paths: ['/api/customer/orders/{id}'], summary: 'Get a customer order', auth: 'customer' },
  { method: 'post', paths: ['/api/customer/orders/{id}/action'], summary: 'Resolve an order item shortage', auth: 'customer', body: object({ itemId: text, resolution: text, notes: text }, ['itemId', 'resolution']), bodyRequired: true },
  { method: 'get', paths: ['/api/admin/orders'], summary: 'List and filter orders', auth: 'admin', query: query('status', 'fulfillmentMethod', 'search', 'limit', 'offset') },
  { method: 'get', paths: ['/api/admin/orders/{id}'], summary: 'Get an order with administrative details', auth: 'admin' },
  { method: 'post', paths: ['/api/admin/orders/{id}/status'], summary: 'Update an order status', auth: 'admin', body: object({ status: text, notes: text, force: boolean }, ['status']), bodyRequired: true },
  { method: 'post', paths: ['/api/admin/orders/{id}/items/{itemId}/status'], summary: 'Update an order item fulfillment status', auth: 'admin', body: object({ status: text, physicalQuantityAvailable: number, blockProductOnline: boolean, reason: text, substituteProductId: text, substituteProductName: text }, ['status']), bodyRequired: true },
  { method: 'post', paths: ['/api/admin/orders/{id}/resolve'], summary: 'Resolve an order inventory issue', auth: 'admin', body: object({ itemId: text, resolution: text, notes: text, substituteItem: object() }, ['resolution']), bodyRequired: true },
  { method: 'post', paths: ['/api/admin/orders/{id}/internal-notes'], summary: 'Add an internal order note', auth: 'admin', body: object({ note: text }, ['note']), bodyRequired: true },
  { method: 'post', paths: ['/api/admin/products/{id}/temporary-override'], summary: 'Set or remove a product availability override', auth: 'admin', body: object({ isOutOfStockOnline: boolean, statusOverride: text, reason: text, sku: text, productName: text }) },
  { method: 'get', paths: ['/api/admin/products/temporary-overrides'], summary: 'List product availability overrides', auth: 'admin' },
  { method: 'get', paths: ['/api/admin/inventory-mismatches'], summary: 'List inventory mismatches', auth: 'admin', query: query('resolved') },
  { method: 'post', paths: ['/api/admin/inventory-mismatches/{id}/resolve'], summary: 'Resolve an inventory mismatch', auth: 'admin', body: object({ notes: text }) },
];

const sessionSecurity: Record<string, string[]>[] = [{ sessionCookie: [] }, { sessionToken: [] }, { bearerAuth: [] }];
const security: Record<Auth, Record<string, string[]>[]> = {
  admin: [{ adminKey: [] }, ...sessionSecurity],
  customer: sessionSecurity,
  webhook: [{ zohoWebhookSecret: [] }, { bearerAuth: [] }],
};

const paths: Record<string, Record<string, object>> = {};
for (const route of routes) {
  for (const path of route.paths) {
    const pathParameters = [...path.matchAll(/\{([^}]+)\}/g)].map(([, name]) => ({
      name, in: 'path', required: true, schema: { type: 'string' },
    }));
    const queryParameters = (route.query ?? []).map(({ name, required, description }) => ({
      name, in: 'query', required: required ?? false, schema: { type: 'string' },
      ...(description ? { description } : {}),
    }));
    const content = route.responseType === 'pdf'
      ? { 'application/pdf': { schema: { type: 'string', format: 'binary' } } }
      : route.responseType === 'document'
        ? Object.fromEntries(['application/pdf', 'image/jpeg', 'image/png', 'image/webp'].map(type => [type, { schema: { type: 'string', format: 'binary' } }]))
        : {
            'application/json': { schema: { type: 'object', additionalProperties: true } },
            ...(route.responseType === 'html' ? { 'text/html': { schema: { type: 'string' } } } : {}),
          };
    const response = {
      200: { description: 'Successful response', content },
      ...(route.responseType === 'redirect' ? { 302: { description: 'Redirect to Zoho authorization' } } : {}),
      default: { description: 'Request failed; details depend on the error.' },
    };
    (paths[path] ??= {})[route.method] = {
      summary: route.summary,
      tags: [path.split('/')[2] || 'API'],
      ...(route.description ? { description: route.description } : {}),
      ...(route.auth ? { security: security[route.auth] } : {}),
      ...(pathParameters.length || queryParameters.length ? { parameters: [...pathParameters, ...queryParameters] } : {}),
      ...(route.body ? { requestBody: { required: route.bodyRequired ?? false, content: { 'application/json': { schema: route.body } } } } : {}),
      responses: response,
    };
  }
}

export const openapi = {
  openapi: '3.0.3',
  info: {
    title: 'Wholesale of Oklahoma API',
    version: '1.0.0',
    description: 'API documentation. Administrative operations require an admin session or admin key; customer operations require a session. Requests made here affect the current environment.',
  },
  servers: [{ url: '/' }],
  paths,
  components: {
    securitySchemes: {
      adminKey: { type: 'apiKey', in: 'header', name: 'X-Admin-Key', description: 'Administrator API key.' },
      sessionCookie: { type: 'apiKey', in: 'cookie', name: 'woo_session', description: 'Session cookie; admin routes require an admin session.' },
      sessionToken: { type: 'apiKey', in: 'header', name: 'X-Session-Token', description: 'Session token; admin routes require an admin session.' },
      bearerAuth: { type: 'http', scheme: 'bearer', description: 'Session token, administrator key, or Zoho webhook secret, as appropriate for the operation.' },
      zohoWebhookSecret: { type: 'apiKey', in: 'header', name: 'X-Zoho-Webhook-Secret' },
    },
  },
};
