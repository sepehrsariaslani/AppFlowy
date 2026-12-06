<?php
/** Hambaft Mail presentation for the Roundcube Elastic interface. */
class hambaft extends rcube_plugin
{
    public function init()
    {
        $this->include_stylesheet('hambaft.css');
        if (str_starts_with(strtolower($_SESSION['language'] ?? ''), 'fa')) {
            rcube::get_instance()->load_language(null, [], [
                'darkmode' => 'حالت تیره',
                'lightmode' => 'حالت روشن',
                'listempty' => 'فهرست خالی است.',
                'keepformatting' => 'حفظ قالب‌بندی',
            ]);
        }
    }
}
