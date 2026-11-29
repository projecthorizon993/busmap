import { memo, type ReactNode } from 'react';
import { motion } from 'motion/react';

interface FloatingActionButtonProps {
  icon: ReactNode;
  onClick: () => void;
  label?: string;
  variant?: 'primary' | 'secondary';
  size?: 'sm' | 'md' | 'lg';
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
  className = '',
}: FloatingActionButtonProps) => {
  const baseClasses = `
    ${sizes[size]}
    rounded-2xl
    flex items-center justify-center
    shadow-float
    transition-all duration-200
    active:scale-95
    backdrop-blur-md
  `;

  const variantClasses =
    variant === 'primary'
      ? 'bg-gradient-to-br from-emerald-500 to-teal-500 text-white hover:from-emerald-400 hover:to-teal-400'
      : 'bg-white/80 dark:bg-gray-900/80 border border-white/50 dark:border-gray-700/60 text-gray-700 dark:text-gray-200 hover:bg-white/95 dark:hover:bg-gray-800/95';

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
