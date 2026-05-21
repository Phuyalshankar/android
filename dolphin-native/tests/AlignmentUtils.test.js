const AlignmentUtils = require('../src/utils/AlignmentUtils');

describe('AlignmentUtils', () => {
    describe('padToAlignment', () => {
        it('should return the original position if alignment is <= 1', () => {
            expect(AlignmentUtils.padToAlignment(5, 1)).toBe(5);
            expect(AlignmentUtils.padToAlignment(10, 0)).toBe(10);
            expect(AlignmentUtils.padToAlignment(20, -5)).toBe(20);
        });

        it('should return the original position if already aligned', () => {
            expect(AlignmentUtils.padToAlignment(8, 4)).toBe(8);
            expect(AlignmentUtils.padToAlignment(16, 8)).toBe(16);
            expect(AlignmentUtils.padToAlignment(32, 16)).toBe(32);
        });

        it('should calculate correct padding for unaligned positions', () => {
            expect(AlignmentUtils.padToAlignment(5, 4)).toBe(8);
            expect(AlignmentUtils.padToAlignment(13, 8)).toBe(16);
            expect(AlignmentUtils.padToAlignment(3, 16)).toBe(16);
        });
    });

    describe('getPaddingNeeded', () => {
        it('should return 0 if alignment is <= 1', () => {
            expect(AlignmentUtils.getPaddingNeeded(5, 1)).toBe(0);
            expect(AlignmentUtils.getPaddingNeeded(10, -2)).toBe(0);
        });

        it('should return 0 if already aligned', () => {
            expect(AlignmentUtils.getPaddingNeeded(12, 4)).toBe(0);
            expect(AlignmentUtils.getPaddingNeeded(24, 8)).toBe(0);
        });

        it('should return the required number of padding bytes', () => {
            expect(AlignmentUtils.getPaddingNeeded(5, 4)).toBe(3); // 5+3=8
            expect(AlignmentUtils.getPaddingNeeded(14, 8)).toBe(2); // 14+2=16
            expect(AlignmentUtils.getPaddingNeeded(17, 16)).toBe(15); // 17+15=32
        });
    });

    describe('createAlignedBuffer', () => {
        it('should return original buffer if alignment is <= 1', () => {
            const buf = Buffer.from([1, 2, 3]);
            expect(AlignmentUtils.createAlignedBuffer(buf, 1)).toBe(buf);
            expect(AlignmentUtils.createAlignedBuffer(buf, 0)).toBe(buf);
        });

        it('should pad the buffer with zeros to meet alignment', () => {
            const buf = Buffer.from([0x01, 0x02, 0x03]); // length 3
            const alignedBuf = AlignmentUtils.createAlignedBuffer(buf, 4);
            
            expect(alignedBuf.length).toBe(4);
            expect(alignedBuf[0]).toBe(0x01);
            expect(alignedBuf[1]).toBe(0x02);
            expect(alignedBuf[2]).toBe(0x03);
            expect(alignedBuf[3]).toBe(0x00);
        });

        it('should not pad if already aligned', () => {
            const buf = Buffer.from([0x01, 0x02, 0x03, 0x04]); // length 4
            const alignedBuf = AlignmentUtils.createAlignedBuffer(buf, 4);
            
            expect(alignedBuf.length).toBe(4);
            // It should be a new buffer or same, but containing same data
            expect(alignedBuf.equals(buf)).toBe(true);
        });
    });

    describe('validateAlignment', () => {
        it('should return true if alignment is <= 1', () => {
            const buf = Buffer.alloc(5);
            expect(AlignmentUtils.validateAlignment(buf, 1)).toBe(true);
            expect(AlignmentUtils.validateAlignment(buf, -4)).toBe(true);
        });

        it('should return true if buffer length is a multiple of alignment', () => {
            const buf = Buffer.alloc(16);
            expect(AlignmentUtils.validateAlignment(buf, 8)).toBe(true);
            expect(AlignmentUtils.validateAlignment(buf, 4)).toBe(true);
            expect(AlignmentUtils.validateAlignment(buf, 16)).toBe(true);
        });

        it('should return false if buffer length is not a multiple of alignment', () => {
            const buf = Buffer.alloc(15);
            expect(AlignmentUtils.validateAlignment(buf, 8)).toBe(false);
            expect(AlignmentUtils.validateAlignment(buf, 4)).toBe(false);
            expect(AlignmentUtils.validateAlignment(buf, 16)).toBe(false);
        });
    });
});
