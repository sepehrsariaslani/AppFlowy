import Image from 'next/image';

export default function HambaftWordmark() {
  return (
    <span className='inline-flex min-w-0 items-center gap-1.5 whitespace-nowrap text-current'>
      <Image src='/hambaft-mark.svg' alt='' width={24} height={24} className='shrink-0' />
      <span className='text-lg font-extrabold leading-none' lang='fa'>هم‌بافت</span>
      <bdi className='hidden text-[10px] font-semibold sm:inline' lang='en'>Hambaft</bdi>
    </span>
  );
}
