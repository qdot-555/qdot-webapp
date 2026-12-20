-- Migration 0089: seed default official Indian government portal URLs on credential_types.
-- Only populates rows where site_url is NULL or blank so custom org URLs are preserved.

UPDATE "credential_types" SET "site_url" = 'https://eportal.incometax.gov.in/iec/foservices/#/login', "updated_at" = now()
WHERE "slug" = 'income-tax' AND ("site_url" IS NULL OR btrim("site_url") = '');

UPDATE "credential_types" SET "site_url" = 'https://services.gst.gov.in/services/login', "updated_at" = now()
WHERE "slug" = 'gst' AND ("site_url" IS NULL OR btrim("site_url") = '');

UPDATE "credential_types" SET "site_url" = 'https://www.tdscpc.gov.in/app/login.xhtml', "updated_at" = now()
WHERE "slug" IN ('tds', 'tds-correction') AND ("site_url" IS NULL OR btrim("site_url") = '');

UPDATE "credential_types" SET "site_url" = 'https://www.mca.gov.in/content/mca/global/en/foportal/fologin.html', "updated_at" = now()
WHERE "slug" = 'mca' AND ("site_url" IS NULL OR btrim("site_url") = '');

UPDATE "credential_types" SET "site_url" = 'https://foscos.fssai.gov.in/', "updated_at" = now()
WHERE "slug" = 'fssai' AND ("site_url" IS NULL OR btrim("site_url") = '');

UPDATE "credential_types" SET "site_url" = 'https://www.ccilindia-lei.co.in/', "updated_at" = now()
WHERE "slug" = 'lei' AND ("site_url" IS NULL OR btrim("site_url") = '');

UPDATE "credential_types" SET "site_url" = 'https://udyamregistration.gov.in/Government-India/Ministry-MSME-registration.htm', "updated_at" = now()
WHERE "slug" = 'msme' AND ("site_url" IS NULL OR btrim("site_url") = '');

UPDATE "credential_types" SET "site_url" = 'https://unifiedportal-emp.epfindia.gov.in/epfo/', "updated_at" = now()
WHERE "slug" IN ('epf', 'epfo') AND ("site_url" IS NULL OR btrim("site_url") = '');

UPDATE "credential_types" SET "site_url" = 'https://www.esic.gov.in/ESICInsurance1/ESICInsurancePortal/PortalLogin.aspx', "updated_at" = now()
WHERE "slug" = 'esic' AND ("site_url" IS NULL OR btrim("site_url") = '');

UPDATE "credential_types" SET "site_url" = 'https://einvoice1.gst.gov.in/', "updated_at" = now()
WHERE "slug" = 'e-invoice' AND ("site_url" IS NULL OR btrim("site_url") = '');

UPDATE "credential_types" SET "site_url" = 'https://www.dgft.gov.in/CP/', "updated_at" = now()
WHERE "slug" = 'iec' AND ("site_url" IS NULL OR btrim("site_url") = '');

UPDATE "credential_types" SET "site_url" = 'https://ipindiaonline.gov.in/trademarkefiling/user/frmLoginNew.aspx', "updated_at" = now()
WHERE "slug" = 'trade-mark' AND ("site_url" IS NULL OR btrim("site_url") = '');

UPDATE "credential_types" SET "site_url" = 'https://sevasindhu.karnataka.gov.in/', "updated_at" = now()
WHERE "slug" = 'seva-sindhu' AND ("site_url" IS NULL OR btrim("site_url") = '');
