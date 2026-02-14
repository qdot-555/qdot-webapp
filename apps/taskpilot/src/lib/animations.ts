/**
 * Framer Motion Animation Utilities
 * 
 * Reusable animation variants, transitions, and presets for consistent
 * micro-interactions throughout the application.
 */

import { Variants, Transition } from "framer-motion";

// ============================================================================
// Transition Presets
// ============================================================================

/** Smooth spring transition for natural feel */
export const springTransition: Transition = {
  type: "spring",
  stiffness: 400,
  damping: 30,
};

/** Quick spring for snappy interactions */
export const quickSpring: Transition = {
  type: "spring",
  stiffness: 500,
  damping: 35,
};

/** Gentle spring for larger movements */
export const gentleSpring: Transition = {
  type: "spring",
  stiffness: 300,
  damping: 25,
};

/** Smooth ease for subtle animations */
export const smoothEase: Transition = {
  duration: 0.2,
  ease: [0.4, 0, 0.2, 1],
};

/** Medium duration ease */
export const mediumEase: Transition = {
  duration: 0.3,
  ease: [0.4, 0, 0.2, 1],
};

// ============================================================================
// Fade Variants
// ============================================================================

export const fadeIn: Variants = {
  hidden: { opacity: 0 },
  visible: { opacity: 1, transition: smoothEase },
  exit: { opacity: 0, transition: { duration: 0.15 } },
};

export const fadeInUp: Variants = {
  hidden: { opacity: 0, y: 10 },
  visible: { opacity: 1, y: 0, transition: springTransition },
  exit: { opacity: 0, y: -5, transition: { duration: 0.15 } },
};

export const fadeInDown: Variants = {
  hidden: { opacity: 0, y: -10 },
  visible: { opacity: 1, y: 0, transition: springTransition },
  exit: { opacity: 0, y: 5, transition: { duration: 0.15 } },
};

export const fadeInScale: Variants = {
  hidden: { opacity: 0, scale: 0.95 },
  visible: { opacity: 1, scale: 1, transition: springTransition },
  exit: { opacity: 0, scale: 0.95, transition: { duration: 0.15 } },
};

// ============================================================================
// Slide Variants
// ============================================================================

export const slideInRight: Variants = {
  hidden: { x: 20, opacity: 0 },
  visible: { x: 0, opacity: 1, transition: springTransition },
  exit: { x: -10, opacity: 0, transition: { duration: 0.15 } },
};

export const slideInLeft: Variants = {
  hidden: { x: -20, opacity: 0 },
  visible: { x: 0, opacity: 1, transition: springTransition },
  exit: { x: 10, opacity: 0, transition: { duration: 0.15 } },
};

// ============================================================================
// Stagger Variants (for lists)
// ============================================================================

export const staggerContainer: Variants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: {
      staggerChildren: 0.05,
      delayChildren: 0.1,
    },
  },
  exit: {
    opacity: 0,
    transition: { staggerChildren: 0.03, staggerDirection: -1 },
  },
};

export const staggerItem: Variants = {
  hidden: { opacity: 0, y: 10 },
  visible: { opacity: 1, y: 0, transition: springTransition },
  exit: { opacity: 0, y: -5, transition: { duration: 0.1 } },
};

export const staggerItemScale: Variants = {
  hidden: { opacity: 0, scale: 0.9 },
  visible: { opacity: 1, scale: 1, transition: quickSpring },
  exit: { opacity: 0, scale: 0.9, transition: { duration: 0.1 } },
};

// ============================================================================
// Modal/Dialog Variants
// ============================================================================

export const modalOverlay: Variants = {
  hidden: { opacity: 0 },
  visible: { opacity: 1, transition: { duration: 0.2 } },
  exit: { opacity: 0, transition: { duration: 0.15 } },
};

export const modalContent: Variants = {
  hidden: { opacity: 0, scale: 0.95, y: 10 },
  visible: { 
    opacity: 1, 
    scale: 1, 
    y: 0, 
    transition: { ...springTransition, delay: 0.05 } 
  },
  exit: { opacity: 0, scale: 0.95, y: 10, transition: { duration: 0.15 } },
};

// ============================================================================
// Dropdown/Popover Variants
// ============================================================================

export const dropdownVariants: Variants = {
  hidden: { 
    opacity: 0, 
    scale: 0.95, 
    y: -5,
  },
  visible: { 
    opacity: 1, 
    scale: 1, 
    y: 0,
    transition: quickSpring,
  },
  exit: { 
    opacity: 0, 
    scale: 0.95, 
    y: -5,
    transition: { duration: 0.1 },
  },
};

// ============================================================================
// Button/Interactive Variants
// ============================================================================

export const buttonTap = {
  scale: 0.98,
  transition: { duration: 0.1 },
};

export const buttonHover = {
  scale: 1.02,
  transition: quickSpring,
};

// ============================================================================
// Success/Error State Variants
// ============================================================================

export const successPulse: Variants = {
  hidden: { scale: 0, opacity: 0 },
  visible: { 
    scale: 1, 
    opacity: 1, 
    transition: { ...gentleSpring, delay: 0.1 } 
  },
};

export const checkmarkPath: Variants = {
  hidden: { pathLength: 0, opacity: 0 },
  visible: { 
    pathLength: 1, 
    opacity: 1,
    transition: { duration: 0.4, delay: 0.2, ease: "easeOut" }
  },
};

// ============================================================================
// Page Transition Variants
// ============================================================================

export const pageTransition: Variants = {
  hidden: { opacity: 0, y: 20 },
  visible: { 
    opacity: 1, 
    y: 0, 
    transition: { duration: 0.4, ease: [0.4, 0, 0.2, 1] }
  },
  exit: { opacity: 0, y: -20, transition: { duration: 0.3 } },
};

// ============================================================================
// Skeleton/Loading Variants
// ============================================================================

export const shimmer: Variants = {
  hidden: { x: "-100%" },
  visible: { 
    x: "100%",
    transition: { 
      repeat: Infinity, 
      duration: 1.5, 
      ease: "linear" 
    }
  },
};

