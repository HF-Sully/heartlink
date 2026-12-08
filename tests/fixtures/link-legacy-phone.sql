-- Synthetic fixture exercised only against isolated Postgres tests.
UPDATE heartlink_user SET "phoneNumber"='+8613900000001',"phoneNumberVerified"=false
WHERE username='13900000001' AND "phoneNumber" IS NULL
AND NOT EXISTS (SELECT 1 FROM heartlink_user WHERE "phoneNumber"='+8613900000001');
