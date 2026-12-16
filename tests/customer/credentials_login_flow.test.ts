import test from 'node:test';
import assert from 'node:assert';
import {
  generateCustomerPassword,
  authStore
} from '../../backend/src/services/authStore.js';
import { databaseStore } from '../../backend/src/repositories/databaseStore.js';

test('Customer Credentials & Login Flow: Password generation rules strictly met', () => {
  for (let i = 0; i < 50; i++) {
    const pwd = generateCustomerPassword(10);
    assert.strictEqual(pwd.length, 10, `Password length must be 10, got ${pwd.length} (${pwd})`);
    assert(/[A-Z]/.test(pwd), `Password must contain uppercase: ${pwd}`);
    assert(/[a-z]/.test(pwd), `Password must contain lowercase: ${pwd}`);
    assert(/[0-9]/.test(pwd), `Password must contain digit: ${pwd}`);
    assert(/[!@#$%&*?]/.test(pwd), `Password must contain symbol: ${pwd}`);
  }
});

test('Customer Credentials & Login Flow: Denied applicant login is completely blocked', async () => {
  const testEmailDenied = `test_deny_${Date.now()}@example.com`;
  const appDenied = await databaseStore.createApplication({
    businessName: 'Denied Smoke Shop LLC',
    dba: 'Denied Smoke',
    contactFirstName: 'Jane',
    contactLastName: 'Denied',
    contactName: 'Jane Denied',
    email: testEmailDenied,
    phone: '4055550199',
    fein: '12-3456789',
    licenseNumber: 'OK-PERMIT-DENY',
    businessType: 'smoke_shop',
    address: {
      street: '123 Denied St',
      city: 'Oklahoma City',
      state: 'OK',
      zip: '73102'
    },
    ageCertified: true,
    taxExemptCertified: true,
    documents: [{
      documentId: 'doc_deny',
      documentType: 'SALES_TAX_PERMIT',
      filename: 'permit.pdf'
    }]
  });

  await databaseStore.updateApplicationStatus(appDenied.id, 'REJECTED', 'admin_tester', 'Compliance verification rejected.');

  let loginDeniedFailed = false;
  try {
    await authStore.login(testEmailDenied, 'AnyPassword123!');
  } catch (err: any) {
    loginDeniedFailed = true;
    assert(
      err.message.includes('ACCOUNT_REJECTED') || err.message.includes('Invalid email or password'),
      `Expected rejection error, got: ${err.message}`
    );
  }
  assert.strictEqual(loginDeniedFailed, true, 'Denied applicant must not be able to log in.');

  await databaseStore.deleteApplication(appDenied.id);
});

test('Customer Credentials & Login Flow: Admin login is not blocked by a pending wholesale application', async () => {
  const adminEmail = `admin_pending_${Date.now()}@example.com`;
  await authStore.setPassword(adminEmail, 'AdminPassword123!');
  await authStore.updateUserRole(adminEmail, 'admin');
  const pendingApplication = await databaseStore.createApplication({
    businessName: 'Admin Wholesale LLC',
    dba: 'Admin Wholesale',
    contactFirstName: 'Admin',
    contactLastName: 'Tester',
    contactName: 'Admin Tester',
    email: adminEmail,
    phone: '4055550199',
    fein: '12-3456789',
    licenseNumber: 'OK-PERMIT-ADMIN',
    businessType: 'smoke_shop',
    address: {
      street: '123 Admin St',
      city: 'Oklahoma City',
      state: 'OK',
      zip: '73102',
    },
    ageCertified: true,
    taxExemptCertified: true,
    documents: [{
      documentId: 'doc_admin',
      documentType: 'SALES_TAX_PERMIT',
      filename: 'permit.pdf',
    }],
  });

  try {
    const loginResult = await authStore.login(adminEmail, 'AdminPassword123!');
    assert.strictEqual(loginResult.user.role, 'admin');
    assert.ok(loginResult.token);
  } finally {
    await databaseStore.deleteApplication(pendingApplication.id);
    await authStore.deleteUser(adminEmail);
  }
});

test('Customer Credentials & Login Flow: Approved customer receives 10-char password, logs in, and browses wholesale catalog', async () => {
  const testEmailApproved = `approved_retailer_${Date.now()}@oklahomashop.com`;
  const appApproved = await databaseStore.createApplication({
    businessName: 'Thunder Wholesale Dispensary',
    dba: 'Thunder Wholesale',
    contactFirstName: 'Bob',
    contactLastName: 'Thunder',
    contactName: 'Bob Thunder',
    email: testEmailApproved,
    phone: '4055550144',
    fein: '98-7654321',
    licenseNumber: 'OK-TAX-PERMIT-4412',
    businessType: 'dispensary',
    address: {
      street: '456 Wholesale Blvd',
      city: 'Tulsa',
      state: 'OK',
      zip: '74103'
    },
    ageCertified: true,
    taxExemptCertified: true,
    documents: [{
      documentId: 'doc_tax_permit',
      documentType: 'SALES_TAX_PERMIT',
      filename: 'salestaxpermit.jpg'
    }]
  });

  const assignedPassword = generateCustomerPassword(10);
  assert.strictEqual(assignedPassword.length, 10);
  assert(/[A-Z]/.test(assignedPassword) && /[a-z]/.test(assignedPassword) && /[0-9]/.test(assignedPassword) && /[!@#$%&*?]/.test(assignedPassword));

  await databaseStore.updateApplicationStatus(appApproved.id, 'APPROVED', 'admin_tester');
  appApproved.assignedPassword = assignedPassword;

  const customerRecord = await databaseStore.createOrUpdateCustomerFromApplication(appApproved, 'admin_tester', assignedPassword);
  assert(customerRecord, 'Customer record must be created');
  assert.strictEqual(customerRecord.temporaryPassword, assignedPassword);

  await authStore.provisionCustomer(customerRecord, assignedPassword);

  // Authenticate using assigned password
  const loginResult = await authStore.login(customerRecord.email, assignedPassword);
  assert(loginResult && loginResult.token, 'Login must return valid session');
  assert.strictEqual(loginResult.user.role, 'approved_customer');
  assert.strictEqual(loginResult.user.email, customerRecord.email);

  // Validate session token unlocks catalog
  const verifiedUser = await authStore.validateSession(loginResult.token);
  assert(verifiedUser, 'Session token must be valid');
  assert.strictEqual(verifiedUser.role, 'approved_customer');

  // Verify wrong password fails
  let wrongPasswordFailed = false;
  try {
    await authStore.login(customerRecord.email, 'WrongPass123!');
  } catch (err: any) {
    wrongPasswordFailed = true;
  }
  assert.strictEqual(wrongPasswordFailed, true);

  // Clean up
  await databaseStore.deleteApplication(appApproved.id);
  await databaseStore.deleteCustomer(customerRecord.id);
  await databaseStore.deleteUser(testEmailApproved);
});
