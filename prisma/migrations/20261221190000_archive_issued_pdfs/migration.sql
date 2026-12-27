CREATE TABLE `IssuedDocumentPdf` (
    `companyId` VARCHAR(191) NOT NULL,
    `documentType` ENUM('QUOTATION', 'INVOICE', 'RECEIPT') NOT NULL,
    `documentId` VARCHAR(191) NOT NULL,
    `version` INTEGER NOT NULL,
    `documentNumber` VARCHAR(191) NULL,
    `pdfKey` VARCHAR(191) NOT NULL,
    `issuedAt` DATETIME(3) NULL,
    `legacy` BOOLEAN NOT NULL DEFAULT false,

    PRIMARY KEY (`companyId`, `documentType`, `documentId`, `version`),
    INDEX `IssuedDocumentPdf_documentType_documentId_version_idx` (`documentType`, `documentId`, `version`),
    CONSTRAINT `IssuedDocumentPdf_companyId_fkey`
        FOREIGN KEY (`companyId`) REFERENCES `Company`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `Invoice` ADD COLUMN `pdfVersion` INTEGER NOT NULL DEFAULT 0;
ALTER TABLE `Quotation` ADD COLUMN `pdfVersion` INTEGER NOT NULL DEFAULT 0;
ALTER TABLE `Receipt` ADD COLUMN `pdfVersion` INTEGER NOT NULL DEFAULT 0;

START TRANSACTION;

INSERT INTO `IssuedDocumentPdf` (`companyId`, `documentType`, `documentId`, `version`, `pdfKey`, `issuedAt`, `legacy`)
SELECT `companyId`, 'INVOICE', `id`, 1, `pdfUrl`, `pdfGeneratedAt`, true FROM `Invoice` WHERE `pdfUrl` IS NOT NULL AND `pdfUrl` <> ''
UNION ALL
SELECT `companyId`, 'QUOTATION', `id`, 1, `pdfUrl`, `pdfGeneratedAt`, true FROM `Quotation` WHERE `pdfUrl` IS NOT NULL AND `pdfUrl` <> ''
UNION ALL
SELECT `companyId`, 'RECEIPT', `id`, 1, `pdfUrl`, `pdfGeneratedAt`, true FROM `Receipt` WHERE `pdfUrl` IS NOT NULL AND `pdfUrl` <> '';

UPDATE `Invoice` SET `pdfVersion` = 1 WHERE `pdfUrl` IS NOT NULL AND `pdfUrl` <> '';
UPDATE `Quotation` SET `pdfVersion` = 1 WHERE `pdfUrl` IS NOT NULL AND `pdfUrl` <> '';
UPDATE `Receipt` SET `pdfVersion` = 1 WHERE `pdfUrl` IS NOT NULL AND `pdfUrl` <> '';

COMMIT;
