import { memo, type ReactNode } from 'react';
import { motion } from 'motion/react';

interface FloatingActionButtonProps {
  icon: ReactNode;
  onClick: () => void;
  label?: string;
  variant?: 'primary' | 'secondary';
  size?: 'sm' | 'md' | 'lg';
  docked?: boolean;
  className?: string;
}

const sizes = {
  sm: 'w-10 h-10',
  md: 'w-12 h-12',
  lg: 'w-14 h-14',
};

const iconSizes = {
  sm: 'w-5 h-5',
  md: 'w-6 h-6',
  lg: 'w-7 h-7',
};

const FloatingActionButtonComponent = ({
  icon,
  onClick,
  label,
  variant = 'secondary',
  size = 'md',
  docked = false,
  className = '',
}: FloatingActionButtonProps) => {
  const baseClasses = `
    ${sizes[size]}
    ${docked ? 'rounded-none' : 'rounded-2xl shadow-float backdrop-blur-xl'}
    flex items-center justify-center
    transition-all duration-200
    active:scale-95
    focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-primary-500
  `;

  const variantClasses =
    variant === 'primary'
      ? 'bg-gradient-to-br from-emerald-500 to-teal-500 text-white hover:from-emerald-400 hover:to-teal-400'
      : docked
        ? 'bg-transparent text-gray-700 dark:text-gray-200 hover:bg-gray-100/70 dark:hover:bg-gray-800/70'
        : 'bg-white/85 dark:bg-gray-900/85 border border-white/60 dark:border-gray-700/60 text-gray-700 dark:text-gray-200 hover:bg-white/95 dark:hover:bg-gray-800/95';

  return (
    <motion.button
      className={`${baseClasses} ${variantClasses} ${className}`}
      onClick={onClick}
      whileTap={{ scale: 0.95 }}
      aria-label={label}
      title={label}
    >
      <span className={iconSizes[size]}>{icon}</span>
    </motion.button>
  );
};

export const FloatingActionButton = memo(FloatingActionButtonComponent);
