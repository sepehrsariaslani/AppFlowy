<?php
// Include after the existing Roundcube configuration for a shared instance.
if (($_SERVER['HTTP_HOST'] ?? '') === 'mail.hambaft.ir') {
    $config['product_name'] = 'هم‌بافت میل';
    $config['language'] = 'fa_IR';
    $config['skin_logo'] = [
        'elastic:login' => 'https://mail.hambaft.ir/plugins/hambaft/brand.svg',
        'elastic:*' => 'https://mail.hambaft.ir/plugins/hambaft/mark.svg',
    ];
    $config['plugins'][] = 'hambaft';
}
